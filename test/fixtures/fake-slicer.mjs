// Stand-in slicer for tests: node fake-slicer.mjs <input> <output>  -> writes tiny G-code
import fs from 'node:fs';
const [input, output] = process.argv.slice(2);
fs.writeFileSync(output, `; fake gcode for ${input.split('/').pop()}\nG28\nG1 X10 Y10 E1\n`);
