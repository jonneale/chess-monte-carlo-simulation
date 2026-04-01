import { Worker } from 'worker_threads';
import { cpus } from 'os';
import { join } from 'path';
import { testConfig } from './monteCarloCandidates';

interface TournamentEncounterPlayer {
    fideId: number;
    name: string;
    rating: number;
}

type Outcome = '1-0' | '0-1' | '1/2-1/2';
interface EncounterGame {
    whiteFideId: number;
    blackFideId: number;
    result: Outcome;
}
interface TournamentEncounterConfig {
    players: TournamentEncounterPlayer[];
    games: EncounterGame[];
}

function runWorker(workerPath: string, workerData: any): Promise<Record<number, number>> {
    return new Promise((resolve, reject) => {
        const worker = new Worker(workerPath, { workerData });
        worker.on('message', resolve);
        worker.on('error', reject);
        worker.on('exit', (code) => {
            if (code !== 0) {
                reject(new Error(`Worker stopped with exit code ${code}`));
            }
        });
    });
}

export async function runMonteCarloMultiThreaded(
    config: TournamentEncounterConfig,
    iterations: number,
    numThreads?: number
): Promise<Map<number, number>> {
    const threadCount = numThreads || cpus().length;
    const iterationsPerThread = Math.floor(iterations / threadCount);
    const remainder = iterations % threadCount;
    const workerPath = join(__dirname, 'monteCarloWorker.js');

    const workerPromises: Promise<Record<number, number>>[] = [];

    for (let i = 0; i < threadCount; i++) {
        const threadIterations = iterationsPerThread + (i < remainder ? 1 : 0);
        workerPromises.push(
            runWorker(workerPath, {
                config,
                iterations: threadIterations,
            })
        );
    }
    const results = await Promise.all(workerPromises);
    const aggregated = new Map<number, number>();
    for (const player of config.players) {
        aggregated.set(player.fideId, 0);
    }

    for (const result of results) {
        for (const [fideId, wins] of Object.entries(result)) {
            const id = Number(fideId);
            aggregated.set(id, aggregated.get(id)! + wins);
        }
    }

    return aggregated;
}

const RUNS = 1_000_000;

async function main() {
    const start = performance.now();
    const results = await runMonteCarloMultiThreaded(testConfig, RUNS);
    const end = performance.now();

    console.log(`Results after ${RUNS.toLocaleString('en')} iterations.`);
    const sortedResults = [...results.entries()]
        .map(([fideId, wins]) => ({
            player: testConfig.players.find(p => p.fideId === fideId)!,
            wins,
            percentage: (wins / RUNS) * 100
        }))
        .sort((a, b) => b.wins - a.wins);

    for (const r of sortedResults) {
        console.log(`- ${r.percentage.toFixed(2).padStart(6, ' ')}% wins - ${r.player.name} (${r.player.rating} rating, wins: ${r.wins})`);
    }

    console.log(`\nCompleted in ${((end - start) / 1000).toFixed(2)}s`);
}

main();
