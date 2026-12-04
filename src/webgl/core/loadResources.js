import { FileLoader, LoadingManager, TextureLoader } from 'three'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

/**
 * Loads every source in parallel. Extra keys of a source (flipY, colorSpace...) are copied onto the loaded file.
 * @param {{ name: string, path: string }[]} sources
 * @param {(progress: number) => void} onProgress
 * @returns {Promise<Record<string, any>>} Loaded files by source name.
 */
export default async function loadResources(sources, onProgress) {
	const manager = new LoadingManager()
	manager.onProgress = (url, loaded, total) => onProgress(loaded / total)
	const textureLoader = new TextureLoader(manager)
	const loaders = {
		glb: new GLTFLoader(manager),
		exr: new EXRLoader(manager),
		hdr: new HDRLoader(manager),
		json: new FileLoader(manager).setResponseType('json'),
		png: textureLoader,
		webp: textureLoader,
	}

	const entries = await Promise.all(
		sources.map(async ({ name, path, ...options }) => {
			const loader = loaders[path.split('.').pop()]
			if (!loader) throw new Error(`No loader for ${path}`)
			return [name, Object.assign(await loader.loadAsync(path), options)]
		}),
	)
	return Object.fromEntries(entries)
}
