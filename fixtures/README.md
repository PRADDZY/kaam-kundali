# Demo and test imagery

The files in `public/demo` are synthetic and included for use in this demonstration. OpenAI ImageGen created photographic contact sheets. The prompts depict a fictional Pune kitchen with under-sink pipework, a woodshop with a cabinet under construction, a living room being painted, two unrelated home scenes, and a kitchen backsplash being tiled. The panels were cropped and compressed to WebP. Every place and job depicted is fictional.

`public/demo/manifest.json` records the SHA-256 of each selection and the exact saved suggestions. The 12 selections contain nine project views, two unrelated scenes, and an exact copy of the first plumbing photo. One cabinet photo starts in the painting group so the contributor can correct it. `demo-seed.json` describes the reviewed fictional portfolio used for deployed smoke checks. It defines three projects with nine distinct images and no real contact destination.

`extra-example.json` is a separate fictional tiling portfolio. Seed it with `npm run seed:demo -- --extras` after verifying the core release. The saved suggestions sample uses the 12 selections in its own manifest.

| Extra image        | SHA-256                                                            |
| ------------------ | ------------------------------------------------------------------ |
| `tilework-01.webp` | `92030c6a490605f61a6458ab8d1cf60a612e9e262eda52a72cccf6cb251dbcc1` |
| `tilework-02.webp` | `656d142a056c36def2661c0724d9999977ac62bcad7e6b89665e9330de470c46` |
| `tilework-03.webp` | `6930e8bdabc520df0bba5d1b1e649595512d39092cc40b6b5f6fc10377840b4a` |

## Input test fixtures

| File                                                 | Expected observation                                   |
| ---------------------------------------------------- | ------------------------------------------------------ |
| `sink-no-metadata.jpg`                               | Missing source date remains a normal state.            |
| `sink-day-one.jpg` and `sink-altered-date.jpg`       | Matching visuals can have different metadata.          |
| `sink-day-one.jpg` and `painting-near-sink-time.jpg` | Similar capture time leaves the two projects distinct. |
| `sink-day-one.jpg` and `sink-day-two.jpg`            | A contributor can group work across days.              |
| `sink-no-metadata.jpg` and `sink-recompressed.jpg`   | Recompression changes original bytes.                  |
| `corrupt.jpg`                                        | The truncated JPEG fails decode.                       |
| `unsupported.gif`                                    | GIF is outside the accepted formats.                   |
| `above-pixel-limit.png`                              | The 25-megapixel PNG exceeds the server decoder cap.   |

The input fixture timestamps were assigned for tests. The public demonstration uses metadata-free WebP images.
