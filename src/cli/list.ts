import { Command } from 'commander';
import fs from 'fs';
import chalk from 'chalk';
import { debug, run, tic } from './run.js';
import { Inventory } from '../intersphinx.js';

export function summarizeInvFile(inv: Inventory) {
  Object.entries(inv.data).forEach(([domainName, domain]) => {
    const numEntries = Object.keys(domain).length;
    console.log(`${chalk.yellow(domainName)} ${numEntries}`);
  });
}

export async function searchInvFile(
  path: string,
  opts?: { domain?: string; limit?: number; includes?: string; summary?: boolean },
) {
  let limit = Number.POSITIVE_INFINITY;
  if (typeof opts?.limit === 'number') {
    if (Number.isNaN(limit)) throw new Error('limit option must be a number');
    limit = opts.limit;
  }
  const search = opts?.includes?.toLowerCase();
  const inv = new Inventory({ path });
  const url = path.startsWith('http') ? `${inv.path}/` : '';
  const toc = tic();
  await inv.load({ readFile: fs.promises.readFile });
  debug(`Inventory loaded in ${toc()}`);
  if (opts?.summary) {
    summarizeInvFile(inv);
    return;
  }
  let count = 0;
  Object.entries(inv.data).forEach(([domainName, domain]) => {
    if (
      opts?.domain &&
      !(
        // exact match or first part matches
        domainName === opts.domain ||
        (!opts.domain.includes(':') && domainName.split(':')[0] === opts.domain)
      )
    ) {
      return;
    }
    Object.entries(domain).forEach(([ref, { location, display }]) => {
      if (count >= limit) return;
      if (
        !search ||
        ref.toLowerCase().includes(search) ||
        location.toLowerCase().includes(search) ||
        display?.toLowerCase().includes(search)
      ) {
        console.log(
          `${chalk.yellow(domainName)} ${display ? chalk.blue(display) : ''} (${chalk.red.bold(
            ref,
          )})\n  ${url}${location}`,
        );
        count += 1;
      }
    });
  });
}

function makeListCLI(program: Command) {
  const command = new Command('list')
    .description('Search an objects.inv')
    .argument('<path>', 'A path to local objects.inv or remote URL')
    .option('--summary', 'Summarize the inventory')
    .option('--domain <domain>', 'Limit to a specific domain')
    .option('--includes <includes>', 'includes this search term', (n) => n.toLowerCase())
    .option('--limit <limit>', 'Limit the printing to the first n entries', (n) => Number(n))
    .action(run(program, searchInvFile));
  return command;
}

export function addSearchCLI(program: Command) {
  program.addCommand(makeListCLI(program));
}
