import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useChatScroll } from '../../apps/native/src/components/useChatScroll.ts';

// Use fresh hook instances to simulate a desk discarding and reopening a clean tab.
// Drive the same scroll and resize callbacks with a small measurable scrollport.
function open(conversationId, options = {}) {
  let chat;
  function Harness({ capture }) {
    const snapshot = useChatScroll({
      scope: 'course-A',
      conversationId,
      messages: [{ id: '1' }, { id: '2' }, { id: '3' }],
      hasMessages: true,
      visible: true,
      pageSize: 2,
      attachmentCount: 0,
      ...options,
    });
    capture(snapshot);
    return null;
  }
  function capture(snapshot) {
    chat = snapshot;
  }
  renderToStaticMarkup(React.createElement(Harness, { capture }));
  const port = { scrollTop: 0, scrollHeight: 1000, clientHeight: 300 };
  chat.conversationContentRef.current = port;
  return { ...chat, port };
}

test('restores the previously visible page when newer messages arrived in another tab', () => {
  const original = open('paged');
  original.port.scrollTop = 216;
  original.handleConversationScroll();
  const returned = open('paged', {
    messages: [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }],
  });
  assert.equal(returned.messageWindowStart, 1);
  returned.port.clientHeight = 0;
  returned.scrollToBottomIfPinned();
  assert.equal(returned.port.scrollTop, 0);
  returned.port.clientHeight = 300;
  returned.scrollToBottomIfPinned();
  assert.equal(returned.port.scrollTop, 216);
  returned.port.scrollHeight += 100;
  returned.scrollToBottomIfPinned();
  assert.equal(returned.port.scrollTop, 216);
});

test('hidden panes cannot overwrite the position and scopes never share it', () => {
  const original = open('scoped');
  original.handleConversationScroll();
  const hidden = open('scoped', { visible: false });
  hidden.port.scrollTop = 650;
  hidden.handleConversationScroll();
  for (const chat of [open('different'), open('scoped', { scope: 'course-B' })]) {
    chat.scrollToBottomIfPinned();
    assert.equal(chat.port.scrollTop, chat.port.scrollHeight);
  }
  const returned = open('scoped');
  returned.scrollToBottomIfPinned();
  assert.equal(returned.port.scrollTop, 0);
  returned.port.scrollTop = 650;
  returned.handleConversationScroll();
  const pinned = open('scoped');
  pinned.scrollToBottomIfPinned();
  assert.equal(pinned.port.scrollTop, pinned.port.scrollHeight);
});
