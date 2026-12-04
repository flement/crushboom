import { defineConfig } from 'vite'
import path from 'path'
import viteBasicSslPlugin from '@vitejs/plugin-basic-ssl'

const root = import.meta.dirname

export default defineConfig({
	root: 'src',
	publicDir: '../public',
	build: {
		outDir: '../dist',
		emptyOutDir: true,
	},
	resolve: {
		alias: {
			'@': path.resolve(root, 'src'),
			webgl: path.resolve(root, 'src/webgl'),
			utils: path.resolve(root, 'src/webgl/utils'),
			scenes: path.resolve(root, 'src/webgl/scenes'),
			components: path.resolve(root, 'src/webgl/components'),
			core: path.resolve(root, 'src/webgl/core'),
		},
	},
	plugins: [viteBasicSslPlugin()],
})
