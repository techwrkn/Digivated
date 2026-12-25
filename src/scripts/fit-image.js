// Shrinks a picture in the browser before it is uploaded, so a request stays small whatever file is chosen.
const SIDE = 256;

export async function fitFile(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Choose a PNG, JPG or WebP image.');
  if (file.size > 10_000_000) throw new Error('Choose an image smaller than 10 MB.');
  const source = URL.createObjectURL(file);
  try { return await fitImage(source); }
  catch { throw new Error('That file couldn’t be read as an image.'); }
  finally { URL.revokeObjectURL(source); }
}

export async function fitImage(source) {
  const image = new Image();
  image.src = source;
  await image.decode();
  // An SVG icon may have no size of its own.
  const width = image.naturalWidth || SIDE, height = image.naturalHeight || SIDE;
  const scale = Math.min(1, SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  // WebP keeps transparency and is small; browsers that cannot encode it return PNG.
  let data = canvas.toDataURL('image/webp', 0.9);
  if (!data.startsWith('data:image/webp') && !data.startsWith('data:image/png')) data = canvas.toDataURL('image/png');
  if (data.length > 230_000) data = canvas.toDataURL('image/jpeg', 0.85);
  return data;
}
