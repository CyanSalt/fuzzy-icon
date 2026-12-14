#!/usr/bin/env node
import type { Stats } from 'node:fs'
import { openAsBlob } from 'node:fs'
import type { DisposableTempDir } from 'node:fs/promises'
import { mkdtempDisposable, readFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  fromIconParkReactPackage,
  fromIconParkVue2Package,
  fromIconParkVuePackage,
  fromSVGSymbolScript,
} from 'extract-svg-icons'
import { cli, define } from 'gunshi'
import pacote from 'pacote'
import type { IndexSource } from 'sketch-svg-match'
import table from 'text-table'
import validatePackageName from 'validate-npm-package-name'
import pkg from '../package.json' with { type: 'json' }
import { createIndex, matchBlob } from '.'

type InputType = 'json' | 'iconify' | 'icon-park-package' | 'svg-symbol-script'

async function loadJSONFile<T>(path: string) {
  const content = await readFile(path, 'utf8')
  return JSON.parse(content) as T
}

function loadIconsFromText(content: string, inputType?: InputType) {
  if (!inputType || inputType === 'json') {
    try {
      return JSON.parse(content) as IndexSource
    } catch (err) {
      if (inputType) throw err
    }
  }
  return fromSVGSymbolScript(content)
}

function createReadonlyDisposableDir(path: string): DisposableTempDir {
  const remove = async () => {}
  return {
    path,
    remove,
    [Symbol.asyncDispose]: remove,
  }
}

async function loadIconsFromDirectory(root: string, inputType?: InputType): Promise<IndexSource> {
  const manifest = await loadJSONFile<{
    name: string,
    iconSet?: { icons: string },
  }>(join(root, 'package.json'))
  if (inputType !== 'iconify' && inputType !== 'icon-park-package') {
    inputType = manifest.iconSet ? 'iconify' : 'icon-park-package'
  }
  if (inputType === 'iconify') {
    return loadJSONFile(
      resolve(root, manifest.iconSet?.icons ?? './icons.json'),
    )
  }
  if (/\bvue-next\b/.test(manifest.name)) {
    return fromIconParkVuePackage(root)
  }
  if (/\bvue\b/.test(manifest.name)) {
    return fromIconParkVue2Package(root)
  }
  return fromIconParkReactPackage(root)
}

async function loadIcons(source: string, inputType?: InputType): Promise<IndexSource> {
  if (!inputType || inputType === 'json' || inputType === 'svg-symbol-script') {
    if (URL.canParse(source)) {
      const response = await fetch(source)
      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`)
      }
      return loadIconsFromText(await response.text(), inputType)
    }
  }
  const stats = await stat(source, { throwIfNoEntry: false }) as Stats | undefined
  if (!inputType || inputType === 'json' || inputType === 'svg-symbol-script') {
    if (stats?.isFile()) {
      return loadIconsFromText(await readFile(source, 'utf8'), inputType)
    } else {
      if (inputType) {
        throw new Error(`Invalid icon source with input type ${inputType}: ${source}`)
      }
    }
  }
  let localPackage: DisposableTempDir
  if (stats?.isDirectory()) {
    localPackage = createReadonlyDisposableDir(source)
  } else if (validatePackageName(source).validForNewPackages) {
    localPackage = await mkdtempDisposable(join(tmpdir(), 'fuzzy-icon-'))
  } else {
    throw new Error(`Invalid icon source: ${source}`)
  }
  await using resolved = localPackage
  if (resolved.path !== source) {
    await pacote.extract(source, resolved.path, {
      registry: process.env.npm_config_registry ?? process.env.NPM_CONFIG_REGISTRY,
    })
  }
  return await loadIconsFromDirectory(resolved.path, inputType)
}

const command = define({
  args: {
    pattern: {
      type: 'positional',
      required: true,
      description: 'Image used to find similar icons',
    },
    source: {
      type: 'positional',
      required: true,
      description: 'Icon source, can be a file or URL, or a directory or name of npm package',
    },
    'input-type': {
      type: 'enum',
      short: 't',
      choices: ['json', 'iconify', 'icon-park-package', 'svg-symbol-script'] as const,
      description: 'Icon source format',
    },
    mode: {
      type: 'enum',
      short: 'm',
      choices: ['alpha', 'luminance'] as const,
      description: 'How to select foreground pixels in bitmaps',
    },
    limit: {
      type: 'string',
      short: 'l',
      default: '10',
      description: 'Maximum number of matches',
    },
    json: {
      type: 'boolean',
      description: 'Output matches as a JSON array',
    },
  },
  async run({ values }) {
    const { pattern, source, 'input-type': inputType, mode, json } = values
    const blob = await openAsBlob(pattern)
    const icons = await loadIcons(source, inputType)
    const index = createIndex(icons)
    const limit = Math.floor(Number(values.limit))
    const matches = await matchBlob(index, blob, {
      mode,
      matchOptions: {
        limit: limit > 0 ? limit : undefined,
      },
    })
    if (json) {
      console.log(JSON.stringify(matches, null, 2))
    } else {
      console.log(table(matches.map(({ id, score }) => [id, score.toFixed(4)]), { align: ['l', 'r'] }))
    }
  },
  rendering: {
    header: null,
  },
})

await cli(process.argv.slice(2), command, {
  name: pkg.name,
  version: pkg.version,
  description: pkg.description,
})
