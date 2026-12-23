// Word for Mac supplies the copied selection as a DOCX in the Package stream
// of an OLE container. Do not follow Link-Source or any file: URL.
use objc2_app_kit::NSPasteboard;
use objc2_foundation::NSString;
use roxmltree::{Document, Node};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    io::{Cursor, Read},
    path::PathBuf,
};
const LIMIT: usize = 12 * 1024 * 1024;

fn package(bytes: &[u8]) -> Option<Vec<u8>> {
    if bytes.len() > LIMIT {
        return None;
    }
    let mut ole = cfb::CompoundFile::open(Cursor::new(bytes)).ok()?;
    let mut data = Vec::new();
    ole.open_stream("/Package")
        .ok()?
        .take((LIMIT + 1) as u64)
        .read_to_end(&mut data)
        .ok()?;
    (data.len() <= LIMIT && data.starts_with(b"PK\x03\x04")).then_some(data)
}

fn same_text(board: &str, plain: &str) -> bool {
    let normalize = |s: &str| s.replace("\r\n", "\n").replace('\r', "\n");
    !plain.trim().is_empty()
        && normalize(board).trim_end_matches('\n') == normalize(plain).trim_end_matches('\n')
}

fn selection(plain: &str) -> Option<Vec<u8>> {
    if plain.is_empty() || plain.len() > LIMIT {
        return None;
    }
    let board = NSPasteboard::generalPasteboard();
    let revision = board.changeCount();
    let value = |key: &str| {
        board
            .stringForType(&NSString::from_str(key))
            .map(|s| s.to_string())
    };
    if value("com.microsoft.appbundleid")? != "com.microsoft.Word" {
        return None;
    }
    let text = value("public.utf8-plain-text")?;
    if !same_text(&text, plain) {
        return None;
    }
    let data = board.dataForType(&NSString::from_str("com.microsoft.Embed-Source"))?;
    if board.changeCount() != revision || data.len() > LIMIT {
        return None;
    }
    package(&data.to_vec())
}

#[tauri::command]
pub fn word_paste_package(window: tauri::Window, plain: String) -> tauri::ipc::Response {
    let bytes = if window.label() == "main" && window.is_focused().unwrap_or(false) {
        selection(&plain)
    } else {
        None
    };
    tauri::ipc::Response::new(bytes.unwrap_or_default())
}

const WORD: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MAIN: &str = "word/document.xml";

fn object_link(link: &[u8]) -> Option<&str> {
    let mut fields = link.split(|b| *b == 0);
    if fields.next()? != b"Word.Document.8" {
        return None;
    }
    let expected = std::str::from_utf8(fields.next()?).ok()?;
    if !expected.starts_with('/')
        || !expected.to_ascii_lowercase().ends_with(".docx")
        || !fields.next()?.starts_with(b"OLE_LINK")
    {
        return None;
    }
    Some(expected)
}

// The Unicode descriptor is needed when the legacy ObjectLink cannot
// represent a non-ASCII file name. Its last DWORD points to the UTF-16 path.
fn object_descriptor(data: &[u8]) -> Option<String> {
    let offset = u32::from_le_bytes(data.get(48..52)?.try_into().ok()?) as usize;
    if offset < 52 || offset % 2 != 0 {
        return None;
    }
    let mut units = data
        .get(offset..)?
        .chunks_exact(2)
        .map(|b| u16::from_le_bytes([b[0], b[1]]));
    let mut value = Vec::new();
    loop {
        let unit = units.next()?;
        if unit == 0 {
            break;
        }
        value.push(unit);
    }
    let path = String::from_utf16(&value).ok()?;
    (path.starts_with('/') && path.to_ascii_lowercase().ends_with(".docx")).then_some(path)
}

// Only query Word for its active file. Clipboard paths are untrusted and
// are used for comparison only, never as paths to open or as script input.
fn current_document(expected: &str) -> Option<Vec<u8>> {
    let output = std::process::Command::new("/usr/bin/osascript")
        .args([
            "-e",
            r#"
if application id "com.microsoft.Word" is not running then return ""
with timeout of 4 seconds
  tell application id "com.microsoft.Word" to set docPath to full name of active document
end timeout
return POSIX path of docPath"#,
        ])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let path = PathBuf::from(
        std::str::from_utf8(&output.stdout)
            .ok()?
            .strip_suffix('\n')?,
    );
    if !path.is_absolute() || path.extension()?.to_str()?.to_ascii_lowercase() != "docx" {
        return None;
    }
    let path = path.canonicalize().ok()?;
    // Word uses /tmp and /var aliases in ObjectLink.
    let same = path == std::path::Path::new(expected)
        || (expected.starts_with("/tmp/") || expected.starts_with("/var/"))
            && path == PathBuf::from(format!("/private{expected}"));
    if !same || path.starts_with("/Volumes") || path.starts_with("/Network") {
        return None;
    }
    let file = std::fs::File::open(path).ok()?;
    let meta = file.metadata().ok()?;
    if !meta.is_file() || meta.len() > LIMIT as u64 {
        return None;
    }
    let mut data = Vec::new();
    file.take(LIMIT as u64 + 1).read_to_end(&mut data).ok()?;
    (data.len() <= LIMIT).then_some(data)
}

#[derive(serde::Serialize, Default)]
pub struct Layout {
    pages: Vec<usize>,
    fields: BTreeMap<String, BTreeMap<String, String>>,
}
#[derive(Default)]
struct Parts {
    media: Vec<[u8; 32]>,
    xml: BTreeMap<String, String>,
}
fn parts(bytes: &[u8]) -> Option<Parts> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).ok()?;
    if archive.len() > 2048 {
        return None;
    }
    let mut out = Parts::default();
    let mut remaining = LIMIT * 3;
    for i in 0..archive.len() {
        let mut file = archive.by_index(i).ok()?;
        let name = file.name().to_owned();
        let media = name.starts_with("word/media/") && !file.is_dir();
        if !media
            && name != MAIN
            && !((name.starts_with("word/header") || name.starts_with("word/footer"))
                && name.ends_with(".xml"))
        {
            continue;
        }
        if file.size() > remaining as u64 {
            return None;
        }
        let mut data = Vec::new();
        (&mut file)
            .take(remaining as u64 + 1)
            .read_to_end(&mut data)
            .ok()?;
        remaining = remaining.checked_sub(data.len())?;
        if media {
            out.media.push(Sha256::digest(&data).into());
        } else if out
            .xml
            .insert(name, String::from_utf8(data).ok()?)
            .is_some()
        {
            return None;
        }
    }
    out.media.sort_unstable();
    Some(out)
}

fn is(n: Node<'_, '_>, tag: &str) -> bool {
    n.has_tag_name((WORD, tag))
}
fn binding(n: Node<'_, '_>) -> Option<String> {
    let props = n.children().find(|c| is(*c, "sdtPr"))?;
    let id = props
        .children()
        .find(|c| is(*c, "id"))?
        .attribute((WORD, "val"))?;
    let xpath = props
        .children()
        .find(|c| is(*c, "dataBinding"))?
        .attribute((WORD, "xpath"))?;
    Some(format!("{id} {xpath}"))
}
fn body<'a>(xml: &'a Document<'_>) -> Option<Vec<Node<'a, 'a>>> {
    Some(
        xml.root_element()
            .children()
            .find(|c| is(*c, "body"))?
            .children()
            .filter(|n| {
                n.is_element()
                    && !matches!(
                        n.tag_name().name(),
                        "sectPr" | "bookmarkStart" | "bookmarkEnd"
                    )
            })
            .collect(),
    )
}
fn signature(block: Node<'_, '_>) -> [u8; 32] {
    let mut hash = Sha256::new();
    hash.update(block.tag_name().name());
    let mut skip_until = 0;
    for n in block.descendants().filter(Node::is_element) {
        if n.range().start < skip_until {
            continue;
        }
        if is(n, "sdt") {
            if let Some(key) = binding(n) {
                hash.update(b"\0sdt\0");
                hash.update(key);
                hash.update([0]);
                skip_until = n.range().end;
                continue;
            }
        }
        match n.tag_name().name() {
            "t" | "delText" | "instrText" => hash.update(n.text().unwrap_or_default()),
            "tc" | "drawing" | "oMath" | "tab" | "tr" | "tbl" | "p" => {
                hash.update([0]);
                hash.update(n.tag_name().name());
                hash.update([0]);
            }
            _ => {}
        }
    }
    hash.finalize().into()
}
fn page_start(block: Node<'_, '_>) -> bool {
    block
        .descendants()
        .find(|n| is(*n, "r"))
        .and_then(|r| r.children().find(|n| n.is_element() && !is(*n, "rPr")))
        .is_some_and(|c| is(c, "lastRenderedPageBreak"))
}
fn bound_values(xml: &Document<'_>) -> BTreeMap<String, String> {
    xml.descendants()
        .filter(|n| is(*n, "sdt"))
        .filter_map(|n| {
            let key = binding(n)?;
            let content = n.children().find(|c| is(*c, "sdtContent"))?;
            let value = content
                .descendants()
                .filter(|t| is(*t, "t"))
                .filter_map(|t| t.text())
                .collect::<String>();
            (value.len() <= 4096).then_some((key, value))
        })
        .collect()
}
// Return only positions and the missing display values of matching controls.
// Neither the original file nor any other document metadata crosses IPC.
fn compare(paste: &[u8], source: &[u8]) -> Option<Layout> {
    let pasted = parts(paste)?;
    let original = parts(source)?;
    if pasted.media != original.media {
        return None;
    }
    let mut layout = Layout::default();
    for (name, xml) in &pasted.xml {
        let Some(other) = original.xml.get(name) else {
            continue;
        };
        let parse = || roxmltree::ParsingOptions {
            nodes_limit: 500_000,
            ..Default::default()
        };
        let clip = Document::parse_with_options(xml, parse()).ok()?;
        let saved = Document::parse_with_options(other, parse()).ok()?;
        if name == MAIN {
            let a = body(&clip)?;
            let b = body(&saved)?;
            if a.is_empty() || a.len() != b.len() {
                return None;
            }
            for (i, (x, y)) in a.into_iter().zip(b).enumerate() {
                if signature(x) != signature(y) {
                    return None;
                }
                if i > 0 && page_start(y) {
                    layout.pages.push(i);
                }
            }
        }
        let mut values = bound_values(&saved);
        let requested = bound_values(&clip);
        values.retain(|k, v| {
            !v.trim().is_empty() && requested.get(k).is_some_and(|s| s.trim().is_empty())
        });
        if !values.is_empty() {
            layout.fields.insert(name.clone(), values);
        }
    }
    (pasted.xml.contains_key(MAIN)
        && original.xml.contains_key(MAIN)
        && (!layout.pages.is_empty() || !layout.fields.is_empty()))
    .then_some(layout)
}

#[tauri::command]
pub async fn word_paste_layout(
    window: tauri::Window,
    plain: String,
    digest: Vec<u8>,
) -> Option<Layout> {
    if window.label() != "main" || !window.is_focused().unwrap_or(false) || digest.len() != 32 {
        return None;
    }
    tauri::async_runtime::spawn_blocking(move || {
        let board = NSPasteboard::generalPasteboard();
        let revision = board.changeCount();
        let read = |key: &str| {
            let data = board.dataForType(&NSString::from_str(key))?;
            (data.len() <= 8192).then(|| data.to_vec())
        };
        let expected = read("com.microsoft.Object-Descriptor")
            .and_then(|v| object_descriptor(&v))
            .or_else(|| {
                read("com.microsoft.ObjectLink").and_then(|v| object_link(&v).map(str::to_owned))
            })?;
        let paste = selection(&plain)?;
        if board.changeCount() != revision || Sha256::digest(&paste)[..] != digest[..] {
            return None;
        }
        let saved = current_document(&expected)?;
        let layout = compare(&paste, &saved)?;
        (board.changeCount() == revision).then_some(layout)
    })
    .await
    .ok()
    .flatten()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    #[test]
    fn changed_or_unrelated_clipboard_is_rejected() {
        assert!(same_text("上\r\n下\r", "上\n下"));
        assert!(!same_text("\r", "\n"));
        assert!(!same_text("甲\t乙", "甲乙"));
        assert!(!same_text("旧版本", "新版本"));
    }
    #[test]
    fn extracts_only_the_package_from_embedded_word_selection() {
        let mut ole = cfb::CompoundFile::create(Cursor::new(Vec::new())).unwrap();
        ole.create_stream("/Link-Source")
            .unwrap()
            .write_all(b"PK\x03\x04other")
            .unwrap();
        let doc = b"PK\x03\x04selection";
        ole.create_stream("/Package")
            .unwrap()
            .write_all(doc)
            .unwrap();
        let data = ole.into_inner().into_inner();
        assert_eq!(package(&data).as_deref(), Some(doc.as_slice()));
        assert!(package(&data[..160]).is_none());
        assert!(package(&[0u8; 32]).is_none());
    }
    #[test]
    fn unicode_source_and_invalid_descriptors() {
        let mut d = vec![0; 52];
        let path = "/Users/a/讲义 第一讲.docx";
        d[48] = 52;
        d.extend(path.encode_utf16().flat_map(u16::to_le_bytes));
        assert!(object_descriptor(&d).is_none());
        d.extend([0, 0]);
        assert_eq!(object_descriptor(&d).as_deref(), Some(path));
        d[48] = 255;
        assert!(object_descriptor(&d).is_none());
        assert!(object_link(b"Word.Document.8\0https://example.org/a.docx\0OLE_LINK1").is_none());
    }
    fn fixture(field: &str, second: &str, image: &[u8]) -> Vec<u8> {
        let mut z = zip::ZipWriter::new(Cursor::new(Vec::new()));
        z.start_file(MAIN, zip::write::SimpleFileOptions::default())
            .unwrap();
        write!(z,r#"<w:document xmlns:w="{WORD}"><w:body><w:p><w:sdt><w:sdtPr><w:id w:val="12"/><w:dataBinding w:xpath="/title"/></w:sdtPr><w:sdtContent><w:r><w:t>{field}</w:t></w:r></w:sdtContent></w:sdt></w:p>{second}</w:body></w:document>"#).unwrap();
        z.start_file("word/media/a.png", zip::write::SimpleFileOptions::default())
            .unwrap();
        z.write_all(image).unwrap();
        z.finish().unwrap().into_inner()
    }
    #[test]
    fn only_complete_matching_copies_can_recover_missing_fields_and_pages() {
        let page = "<w:p><w:r><w:lastRenderedPageBreak/><w:t>正文</w:t></w:r></w:p>";
        let source = fixture("课程", page, b"a");
        let paste = fixture("  ", "<w:p><w:r><w:t>正文</w:t></w:r></w:p>", b"a");
        let result = compare(&paste, &source).unwrap();
        assert_eq!(result.pages, [1]);
        assert_eq!(result.fields[MAIN]["12 /title"], "课程");
        assert!(compare(&fixture("", "", b"a"), &source).is_none());
        assert!(compare(&fixture("", page, b"b"), &source).is_none());
        assert!(compare(&fixture("", &page.replace("正文", "改动"), b"a"), &source).is_none());
        assert!(compare(&fixture("刚修改", page, b"a"), &source)
            .unwrap()
            .fields
            .is_empty());
        assert!(compare(&paste, &source[..64]).is_none());
    }
}
