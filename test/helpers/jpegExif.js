/** Minimalny plik JPEG z blokiem EXIF (APP1) zawierającym DateTimeOriginal. */
export function jpegWithExif(dateTime, { bigEndian = false, tag = 0x9003 } = {}) {
  const le = !bigEndian;
  const str = new TextEncoder().encode(dateTime + '\0'); // 20 bajtów
  // TIFF: nagłówek(8) + IFD0(2+12+4=18) + ExifIFD(18) + tekst
  const ifd0 = 8;
  const exifIfd = ifd0 + 18;
  const strOff = exifIfd + 18;
  const tiff = new DataView(new ArrayBuffer(strOff + str.length));
  const u16 = (o, v) => tiff.setUint16(o, v, le);
  const u32 = (o, v) => tiff.setUint32(o, v, le);
  tiff.setUint8(0, le ? 0x49 : 0x4d);
  tiff.setUint8(1, le ? 0x49 : 0x4d);
  u16(2, 42);
  u32(4, ifd0);
  u16(ifd0, 1);
  u16(ifd0 + 2, 0x8769); // ExifIFDPointer
  u16(ifd0 + 4, 4); // LONG
  u32(ifd0 + 6, 1);
  u32(ifd0 + 10, exifIfd);
  u32(ifd0 + 14, 0);
  u16(exifIfd, 1);
  u16(exifIfd + 2, tag);
  u16(exifIfd + 4, 2); // ASCII
  u32(exifIfd + 6, str.length);
  u32(exifIfd + 10, strOff);
  u32(exifIfd + 14, 0);
  new Uint8Array(tiff.buffer).set(str, strOff);

  const exifHeader = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0, 0]);
  const payloadLen = exifHeader.length + tiff.byteLength + 2;
  const out = new Uint8Array(2 + 2 + payloadLen + 2);
  out.set([0xff, 0xd8, 0xff, 0xe1, payloadLen >> 8, payloadLen & 0xff], 0);
  out.set(exifHeader, 6);
  out.set(new Uint8Array(tiff.buffer), 12);
  out.set([0xff, 0xd9], out.length - 2);
  return out;
}

