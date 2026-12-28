// Some reviewed scans contain fragments of adjacent questions or answer markers. Match only
// these exact assets. Never infer a trim from white space or an image ID.
type Frame = [
  width: number,
  height: number,
  digest: string,
  x: number,
  y: number,
  w: number,
  h: number,
];
// This source pairs a data table with a curve. Some questions also
// print the complete table as native Word cells. Only those need the curve alone.
const chartWithTable: Frame = [
  1450,
  697,
  '9097cbd09e44d9231f0ccbdba776f342c4ecee55519f6254606356283d533c3b',
  745,
  0,
  705,
  697,
];
const frames: Frame[] = [
  // The space above the scatter plots contains part of an answer bubble.
  [955, 635, '85bb593c898a2261c5e1b767aeb60e7e4402e5dc9155705b3548051b0d3e2694', 0, 14, 955, 621],
  [953, 630, 'f03ab7945229426cb1a4912747a758b4d7964f7036aceb3eda0868dd1d371452', 0, 14, 953, 616],
  [627, 315, 'aa66ee972ae9010aca3da3acb18872eac86fd8bcb76fe46e82e4d61c0d4248d3', 0, 30, 627, 285],
  [397, 207, 'f0a296e41ec60e8edc4a59ba5e6e4f9a52e96d0414c37bed8ed9e1eb66cc335b', 0, 29, 397, 178],
  [343, 286, '8bcd840dd1359dd732507031676b9ed2a71557df651fc08bd902a6ff77609766', 0, 29, 343, 257],
  [343, 653, 'ca3c03b63be5de16281788188a16a78f6640608bcbf465030e4ae828fc98dddb', 0, 34, 343, 619],
  [780, 356, 'cb7e12d53b137dbaecb5d2c9103d342a2707561c8e903307a3abaf74dc737d8d', 0, 84, 780, 205],
  [780, 514, '00194fcf22fd1a68cb4d1afeb718b3b2cb26bc1ed13744dc37fa1a59ca0ed39e', 0, 69, 780, 393],
  [780, 326, '005dc976a869f31eac2b4ee52a3ae1b1949dd4216ec8413be4b11f067a54f7cb', 0, 84, 780, 177],
  [1238, 326, '35fc557ddabe2b2d1ae686eaf5b61c24ce797008c9326a1e054d819f2e956330', 0, 0, 1238, 208],
  [1391, 335, 'f46acddcbac5af10acb7e1c0f54eaec74ae05c16d6ef7aaaface9804efc7d5e2', 0, 52, 1391, 223],
  [213, 277, 'f41daa0d73fe2818dd23ef7238bed07b84ebbb7f99d325b5fbd8a49d4f22ecc2', 0, 18, 213, 200],
  [313, 286, '409f6e839628630661ba8a23ec919891e036313027d14e6863eb3245e75f0942', 0, 58, 313, 228],
  [543, 247, '9c39e5e1025a8f3376913db83fa2bfe595c6e5edfa5789bd76e86aff138419ed', 0, 52, 543, 195],
  [580, 197, 'fdd91c8b516674c9ee3b3172616f4542e89f605122b58bcbeadaab9af7dcc518', 0, 56, 580, 141],
  [588, 207, 'd8792377b023357f5c15679e150ed9dcf627de99d7ca05caef796c2867162b6a', 0, 34, 588, 173],
  [412, 435, '8b86fb6c93483309d35517bbc544782b239963dfbc4dd2a40db3a8a01af39948', 0, 67, 412, 368],
  [1491, 514, 'ffc756a75ed04670c14bf6c02709361f7005f4d03b85d219b992d71f49fbada0', 0, 24, 1491, 490],
  [1491, 316, '8ecd0e427cdfb7b20a9e957ee29cc446bd2ecb46ad0a1b0e9544ead7f7b89b44', 0, 23, 1491, 254],
  [1216, 236, '69f0d1a93746a4744ca265370c590a959c4894379e71d6f11d54987cf2885336', 0, 54, 1216, 182],
  [1017, 227, 'cbd3f5d601f5e925ed35b48125e84dd7130c152d6060ac59d68f9d71fe37e75f', 36, 63, 949, 164],
  [1216, 247, 'de2cb294aeb6918ad8dd342b8ff3c886cd39028b6ed8b23d8100ba418ad62f1c', 0, 29, 1216, 193],
  [1216, 257, 'f2c96ff10974238b6ebdb395fd4912adc4289fe2b574ceb736c501976e2cd4e7', 0, 32, 1216, 190],
  [1216, 217, '7527d2760cbea4a8c611454de77a5dbab41088e5c12fed7890ab96e1095f9554', 0, 56, 1216, 161],
  [1216, 266, 'd3f82379c19881177bd0817068a84e98d552562409a750813ebc340642dace1b', 0, 59, 1216, 207],
  [1216, 256, '4e9aa2f9710224c91f70ed3770e79a29b13ede1533b129fe8aee8a18ac2e46ef', 0, 32, 1216, 224],
  [1216, 276, '86d225c13ccece456aa7858030dd092b31241895d5f445be2894e68af7a7299f', 0, 32, 1216, 208],
  [1277, 227, '3b208e981cf4413ea45634a62714c29c87724e7ed4a5842053d555c30133a695', 0, 32, 1277, 195],
  [1216, 246, 'f34a339f24160dc33dabd6db0d9592f9b6577b9f292328ec17e5edbbcad05de0', 0, 65, 1216, 160],
  [1216, 256, 'a779d8b70147f573707624c6a796721fb6b501f4250283038942d8a167d59029', 0, 44, 1216, 188],
  [1216, 207, 'a6f3f4d27529133b054f61fa9df498468dfed0bd3ce6e068e1c7b20ebae95c02', 0, 33, 1216, 142],
  [1216, 266, 'e62ca982efc9fc99162271756b5a3ee06703fc3e3938d8d83917e39ef6723dbe', 0, 53, 1216, 213],
  [940, 752, 'f6b3f2daccfe1bbcb2eb0517dceff6200dbef6f620c25369f84dbfe5db70ac76', 0, 44, 940, 708],
  [1437, 296, 'bf20af1a2276f790838b74426ae9154cf2542d2b9ad7fb0fedaef406314ab505', 0, 67, 1437, 157],
  [879, 315, '711bfee612d176351b52976b735a2df915ec92c2520ea57c4a82d74615626e7d', 0, 0, 879, 269],
  [634, 247, '977682085a6979c84a3562aea847baba215046ecca301cd3250ad8e10f9480da', 0, 0, 634, 195],
  [733, 266, 'ae80b921407f05c19905e0e212514d3216d0632652cab920b7be8c25bed8f91d', 0, 0, 733, 255],
  [695, 266, 'f84d4801153cb6fff8abef31c9031b7770d960033b3ecc23175cdb01800211ce', 0, 0, 695, 233],
  [534, 544, 'efbf25be1e2269824c8c12baaec6b4723027b78ab254a683ef68a148d9927a4a', 0, 0, 534, 512],
  [1162, 257, '7e9665dcca0ff01f8bb911a4759e88923d5ba1b22f050275392b93d70d1039d2', 0, 19, 1162, 238],
  [1253, 969, '8fae9742aeb5f01475df325320c413290b375418430fa48f045167c86bf37333', 0, 0, 1253, 937],
];

export async function printedImageBounds(
  src: string,
  width: number,
  height: number,
  tablePrinted = false,
) {
  const candidates = tablePrinted ? [...frames, chartWithTable] : frames;
  const full = { x: 0, y: 0, width, height };
  if (
    !candidates.some(([w, h]) => w === width && h === height) ||
    !globalThis.crypto?.subtle ||
    !/^data:image\/(?:png|webp);base64,/.test(src)
  )
    return full;
  try {
    const bytes = Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    const digest = Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    const frame = candidates.find(([w, h, key]) => w === width && h === height && key === digest);
    if (frame) {
      const [, , , x, y, w, h] = frame;
      return { x, y, width: w, height: h };
    }
  } catch {
    // Some WebViews lack a usable digest API. The complete figure is safe.
  }
  return full;
}
