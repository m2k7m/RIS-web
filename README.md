# RIS web

A frontend-only reverse image search tool. Paste a public image URL or upload an
image, then open the same image in five search engines at once.

Live site: <https://m2k7m.github.io/RIS-web/>

## Features

- Upload an image file or paste a public image URL.
- Search across Google Lens, Yandex, Bing, TinEye, and ImgOps.
- Arabic and English UI with automatic RTL support.
- No backend, no build step, no analytics.

## How it works

1. Choose a file or paste an image URL.
2. Press **Search**. For files, the image is uploaded to Yandex (or Catbox) to get
   a public URL.
3. The page generates reverse-search links for the five engines. Each engine
   opens in a new tab.

## Run it locally

ES modules need an HTTP server:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000/>.

## Credits

me.

## License

MIT
