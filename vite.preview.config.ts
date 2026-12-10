// 배포 전 로컬 미리보기: npm run preview:local
// 로그인은 가짜(?role=admin / ?role=user), 팀 데이터는 가상의 팀, 저장은 서버로 보내지 않음 (preview/previewApi.ts)
import { defineConfig, mergeConfig } from 'vite'
import path from 'path'
import baseConfig from './vite.config.ts'

const apiFile = path.resolve(__dirname, 'src/api.ts')
const previewApiFile = path.resolve(__dirname, 'preview/previewApi.ts')

// 미리보기에서 올린 게시글 사진: 이 컴퓨터의 개발 서버 메모리에만 있고 서버를 끄면 사라짐
const images = new Map<string, { type: string; body: Buffer }>()

export default mergeConfig(baseConfig, defineConfig({
  plugins: [
    {
      name: 'preview-post-image',
      configureServer(server) {
        server.middlewares.use('/team_post/image/', (req, res) => {
          const id = (req.url ?? '').slice(1)
          if (req.method === 'PUT') {
            const chunks: Buffer[] = []
            req.on('data', c => chunks.push(c))
            req.on('end', () => {
              images.set(id, { type: req.headers['content-type'] ?? '', body: Buffer.concat(chunks) })
              res.end()
            })
            return
          }
          const image = images.get(id)
          if (!image) res.statusCode = 404
          else res.setHeader('Content-Type', image.type)
          res.end(image?.body)
        })
      },
    },
    {
      name: 'preview-api',
      enforce: 'pre',
      async resolveId(source, importer, options) {
        if (!importer || !/(^|\/)api$/.test(source)) return null
        const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
        return resolved && path.resolve(resolved.id) === apiFile ? previewApiFile : null
      },
    },
  ],
  server: { port: 5174, strictPort: true },
}))
