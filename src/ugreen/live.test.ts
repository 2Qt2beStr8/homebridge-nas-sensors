import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FrameReader, frame } from './live.js';

const plain = (opcode: number, content: Buffer): Buffer => {
  const length = Buffer.alloc(10);
  if (content.length < 126) {
    return Buffer.concat([Buffer.from([0x80 | opcode, content.length]), content]);
  }
  if (content.length < 65_536) {
    length.writeUInt8(126, 1);
    length.writeUInt16BE(content.length, 2);
    length.writeUInt8(0x80 | opcode, 0);
    return Buffer.concat([length.subarray(0, 4), content]);
  }
  length.writeUInt8(0x80 | opcode, 0);
  length.writeUInt8(127, 1);
  length.writeBigUInt64BE(BigInt(content.length), 2);
  return Buffer.concat([length, content]);
};

test('finds control frames between messages of any length, also in small pieces', () => {
  const stream = Buffer.concat([
    plain(1, Buffer.from('hello')), plain(9, Buffer.from('a')), plain(2, Buffer.alloc(200, 9)), plain(9, Buffer.alloc(0)), plain(1, Buffer.alloc(70_000, 9)), plain(8, Buffer.from('end')),
  ]);
  for (const size of [1, 2, 3, 7, 1_000, stream.length]) {
    const found: [number, string][] = [];
    const reader = new FrameReader((opcode, content) => found.push([opcode, content.toString()]));
    for (let start = 0; start < stream.length; start += size) {
      reader.add(stream.subarray(start, start + size));
    }
    assert.deepEqual(found, [[9, 'a'], [9, ''], [8, 'end']], `pieces of ${size} bytes`);
  }
});

test('masks what it sends', () => {
  for (const length of [0, 5, 125, 126, 300]) {
    const content = Buffer.alloc(length, 'abc');
    const sent = frame(1, content);
    const start = length < 126 ? 2 : 4;
    assert.equal(sent.readUInt8(0), 0x81);
    assert.equal(sent.readUInt8(1), 0x80 | Math.min(length, 126));
    const mask = sent.subarray(start, start + 4);
    assert.deepEqual(Buffer.from(sent.subarray(start + 4).map((byte, index) => byte ^ (mask[index % 4] ?? 0))), content);
  }
});
