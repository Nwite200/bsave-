import { copyFileSync } from 'node:fs'
const [dir, file] = process.argv.slice(2)
copyFileSync(`${dir}/${file}`, `${dir}/index.html`)
console.log(`entry ${dir}/${file} -> ${dir}/index.html`)
