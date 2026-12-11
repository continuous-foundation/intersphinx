import chalk from 'chalk';
import type { Command } from 'commander';

/** Runs a command's action, printing an error (with its stack under `--debug`) and exiting 1. */
export function run<A extends unknown[]>(program: Command, action: (...args: A) => Promise<void>) {
  return async (...args: A) => {
    try {
      await action(...args);
    } catch (error) {
      if (program.opts().debug) console.error(error);
      else console.error(chalk.red((error as Error).message));
      process.exit(1);
    }
  };
}

/** A timer: `toc()` is the time since `tic()` as text. */
export function tic() {
  const start = performance.now();
  return () => `${Math.round(performance.now() - start)} ms`;
}

/** Prints to stderr under `--debug`, so it never mixes with a command's output. */
export function debug(message: string) {
  if (process.argv.includes('--debug') || process.argv.includes('-d')) console.error(message);
}
