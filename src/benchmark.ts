import { cpus } from 'os';
import { runMonteCarloOriginal, testConfig } from './monteCarloCandidates';
import { runMonteCarloMultiThreaded } from './monteCarloMultiThreaded';

const ITERATIONS = 1_000_000;

async function main() {
    console.log('='.repeat(70));
    console.log('MONTE CARLO BENCHMARK');
    console.log('='.repeat(70));
    console.log(`Iterations: ${ITERATIONS.toLocaleString()}`);
    console.log(`CPU Cores: ${cpus().length}`);
    console.log();

    // Run Original
    console.log('ORIGINAL (single-threaded)');
    console.log('-'.repeat(70));
    const startOrig = performance.now();
    runMonteCarloOriginal(testConfig, ITERATIONS);
    const endOrig = performance.now();
    const durationOrig = endOrig - startOrig;
    console.log(`Time: ${durationOrig.toFixed(2)}ms (${(durationOrig / 1000).toFixed(2)}s)`);
    console.log();

    // Run Multi-threaded
    console.log('OPTIMISED (multi-threaded)');
    console.log('-'.repeat(70));
    const startMT = performance.now();
    await runMonteCarloMultiThreaded(testConfig, ITERATIONS);
    const endMT = performance.now();
    const durationMT = endMT - startMT;
    console.log(`Time: ${durationMT.toFixed(2)}ms (${(durationMT / 1000).toFixed(2)}s)`);
    console.log();

    // Summary
    console.log('='.repeat(70));
    console.log('SUMMARY');
    console.log('='.repeat(70));
    const speedup = durationOrig / durationMT;
    console.log(`Speedup: ${speedup.toFixed(1)}x faster`);
    console.log(`Time saved: ${((durationOrig - durationMT) / 1000).toFixed(2)}s`);
    console.log('='.repeat(70));
}

main();
