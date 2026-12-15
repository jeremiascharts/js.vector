import { automatic } from "./automatic";
import { vectorize } from "./engine";
import { prepareCut } from "./geometry";
self.onmessage = async ({ data }) => {
  const { id, kind } = data;
  try {
    if (kind === "cut") {
      self.postMessage({
        id,
        result: prepareCut(data.doc, data.settings, data.silhouette),
      });
      return;
    }
    const image = {
      width: data.width,
      height: data.height,
      data: new Uint8ClampedArray(data.pixels),
    } as ImageData;
    if (kind === "silhouette")
      for (let i = 0; i < image.data.length; i += 4) {
        image.data[i] =
          image.data[i + 1] =
          image.data[i + 2] =
            image.data[i + 3] >= 128 ? 0 : 255;
        image.data[i + 3] = 255;
      }
    const chosen = data.detect
      ? { ...automatic(image), preview: data.settings.preview }
      : data.settings;
    const run = (settings: typeof chosen) =>
      vectorize(
        image,
        settings,
        (stage) => self.postMessage({ id, stage }),
        data.detect,
      );
    let result;
    try {
      result = await run(chosen);
    } catch (error) {
      if (!data.detect || chosen.engine !== "ink") throw error;
      result = await run(data.settings);
    }
    self.postMessage({
      id,
      result: {
        ...result,
        chosen:
          result.engine === "Flat" || result.engine === "Gradient"
            ? {
                ...chosen,
                speckle: 0,
                colors: Math.max(
                  2,
                  new Set(result.doc.paths.map((p) => p.color)).size,
                ),
              }
            : result.engine === "Ink"
              ? chosen
              : (result.settings ?? data.settings),
      },
    });
  } catch (error) {
    self.postMessage({
      id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
