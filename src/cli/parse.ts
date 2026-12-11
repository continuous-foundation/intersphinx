import { Command } from 'commander';
import fs from 'fs';
import { extname } from 'path';
import { dump } from 'js-yaml';
import { debug, run, tic } from './run.js';
import { Inventory } from '../intersphinx.js';

export async function parseInvFile(path: string, output?: string) {
  const inv = new Inventory({ path });
  const toc = tic();
  await inv.load({ readFile: fs.promises.readFile });
  debug(`Inventory loaded in ${toc()}`);
  if (!output) {
    console.log(dump(inv.data));
    return;
  }
  switch (extname(output)) {
    case '.yaml':
    case '.yml': {
      const data = dump(inv.data);
      fs.writeFileSync(output, data);
      return;
    }
    case '.json': {
      fs.writeFileSync(output, JSON.stringify(inv.data));
      return;
    }
    default:
      throw new Error('Extension for output must be .json or .yml');
  }
}

function makeParseCLI(program: Command) {
  const command = new Command('parse')
    .description('Parse a local objects.inv')
    .argument('<path>', 'A path to local objects.inv or remote URL')
    .argument('[output]', 'An output file to write to')
    .action(run(program, parseInvFile));
  return command;
}

export function addParseCLI(program: Command) {
  program.addCommand(makeParseCLI(program));
}
