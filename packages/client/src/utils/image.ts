export const getImageFromDataTransfer = (items: DataTransferItemList): File | null => {
  const image = [...items].find((item) => item.type.includes('image'));

  return image ? image.getAsFile() : null;
};

export const imageToPng = async (image: HTMLImageElement): Promise<Blob> => {
  const src = image.currentSrc || image.src;
  let source = image;
  if (image.crossOrigin === null && new URL(src).origin !== location.origin) {
    // Request CORS access without changing the image displayed in the article.
    source = new Image();
    source.crossOrigin = 'anonymous';
    source.referrerPolicy = image.referrerPolicy;
    source.src = src;
  }
  if (!source.complete) await source.decode();

  const canvas = document.createElement('canvas');
  canvas.width = source.naturalWidth;
  canvas.height = source.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not encode image'));
    }, 'image/png');
  });
};
