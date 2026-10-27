import React, { useCallback, useState } from "react";
import { Image } from "react-native";
import { EmptyMedia } from "./foundations.tsx";
import { usePublicResource } from "./public-resource.ts";
import { temporaryFile, type LocalFile } from "./lesson-files.tsx";
import { matchesPublishedShape } from "./public-content.ts";
import {
  socialImagePath,
  type SocialApi,
  type SocialImage as Picture,
} from "./social-data.ts";
import { AppError } from "./contracts.ts";
import type { LessonFile } from "./transport.ts";

/** Account-bound images remain private transient files, cleared by blur/logout/background. */
export function SocialImage({
  api,
  image,
  width,
}: {
  api: SocialApi;
  image: Picture;
  width: number;
}) {
  const path = socialImagePath(image.id, width);
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        let local: LocalFile | undefined;
        signal.addEventListener("abort", () => local?.dispose(), {
          once: true,
        });
        try {
          const bytes = await api.request(
            path,
            (value) => value as LessonFile,
            { signal, response: "image" },
          );
          if (signal.aborted) throw new AppError("CANCELLED");
          local = temporaryFile(bytes);
          await new Promise<void>((resolve, reject) =>
            Image.getSize(
              local!.uri,
              (w, h) =>
                matchesPublishedShape(w, h, 4 / 5)
                  ? resolve()
                  : reject(new AppError("INVALID_RESPONSE")),
              () => reject(new AppError("INVALID_RESPONSE")),
            ),
          );
          if (signal.aborted) throw new AppError("CANCELLED");
          return local;
        } catch (error) {
          local?.dispose();
          throw error;
        }
      },
      [api, path],
    ),
  );
  const [failed, setFailed] = useState<string>();
  return resource.data && failed !== resource.data.uri ? (
    <Image
      source={{ uri: resource.data.uri }}
      accessibilityLabel={image.alt}
      resizeMode="contain"
      onError={() => setFailed(resource.data?.uri)}
      style={{ width, height: (width * 5) / 4, borderRadius: 12 }}
    />
  ) : (
    <EmptyMedia width={width} ratio={4 / 5} />
  );
}
