# fuzzy-icon

[![npm](https://img.shields.io/npm/v/fuzzy-icon.svg)](https://www.npmjs.com/package/fuzzy-icon)
[![AI Declaration: pair](https://img.shields.io/badge/䷼%20AI--DECLARATION-pair-ffedd5?labelColor=ffedd5)](./AI-DECLARATION.md)

Find similar icons in an existing icon set.

## Installation

```shell
pnpm add -D fuzzy-icon
```

## Usage

```js
import { openAsBlob } from 'node:fs'
import { createIndex, matchBlob } from 'fuzzy-icon'

// Create an index
// See https://github.com/antfu/sketch-svg-match
const index = createIndex({
  'foo': '<svg>...</svg>',
  'bar': '<svg>...</svg>',
})

const blob = await openAsBlob('pattern.png')
const matches = await matchBlob(index, blob)
```

### CLI

```shell
pnpm dlx fuzzy-icon --mode luminance pattern.png /path/to/icons
```
