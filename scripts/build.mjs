import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'

async function bundle(entry, define = {}) {
  const result = await build({
    entryPoints: [entry],
    write: false,
    bundle: true,
    format: 'iife',
    target: 'es2021',
    minify: true,
    define,
  })
  return result.outputFiles[0].text
}

async function html() {
  const [worker, template, style] = await Promise.all([
    bundle('src/worker.js'),
    readFile('index.html', 'utf8'),
    readFile('src/style.css', 'utf8'),
  ])
  const main = await bundle('src/app.js', { INK_WORKER: JSON.stringify(worker) })
  return template
    .replace('<link rel="stylesheet" href="./src/style.css">', () => '<style>' + style + '</style>')
    .replace(
      '<script type="module" src="./src/app.js"></script>',
      () => '<script>' + main.replaceAll('</script', '<\\/script') + '</script>',
    )
}

if (process.argv.includes('--serve')) {
  const port = Number(process.env.PORT || 5173)
  const server = createServer(async (req, res) => {
    if (!['/', '/index.html'].includes(req.url.split('?')[0])) {
      res.writeHead(404)
      res.end()
      return
    }
    try {
      const page = await html()
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(page)
    } catch (e) {
      res.writeHead(500)
      res.end(String(e))
    }
  })
  server.listen(port, '127.0.0.1', () =>
    console.log('Inkblot http://127.0.0.1:' + server.address().port),
  )
} else {
  await mkdir('dist', { recursive: true })
  await writeFile('dist/index.html', await html())
  console.log('Standalone playground built at dist/index.html')
}
