import { parentPort, workerData } from 'worker_threads';
import drawProbability from './drawProbability';

const WHITE_POINTS_BY_OUTCOME = {
    '1-0': 1,
    '0-1': 0,
    '1/2-1/2': 0.5,
};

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

interface PendingGame {
    whiteIdx: number;
    blackIdx: number;
    whiteRating: number;
    blackRating: number;
    winProb: number;
    drawProb: number;
}

class OptimizedEncounterTable {
    private playerCount: number;
    private points: Float64Array;
    private ratings: Float64Array;
    private fideIds: number[];
    private fideIdToIndex: Map<number, number>;
    private initialPoints: Float64Array;
    private pendingGames: PendingGame[];

    constructor(config: TournamentEncounterConfig) {
        this.playerCount = config.players.length;
        this.points = new Float64Array(this.playerCount);
        this.ratings = new Float64Array(this.playerCount);
        this.initialPoints = new Float64Array(this.playerCount);
        this.fideIds = [];
        this.fideIdToIndex = new Map();

        for (let i = 0; i < config.players.length; i++) {
            const player = config.players[i];
            this.fideIds.push(player.fideId);
            this.fideIdToIndex.set(player.fideId, i);
            this.ratings[i] = player.rating;
        }

        for (const game of config.games) {
            const whiteIdx = this.fideIdToIndex.get(game.whiteFideId)!;
            const blackIdx = this.fideIdToIndex.get(game.blackFideId)!;
            const points = WHITE_POINTS_BY_OUTCOME[game.result];

            this.initialPoints[whiteIdx] += points;
            this.initialPoints[blackIdx] += (1 - points);
        }

        this.pendingGames = [];
        const played = new Set<number>();

        // Mark only the games that were actually played (with the specific colors)
        for (const game of config.games) {
            const whiteIdx = this.fideIdToIndex.get(game.whiteFideId)!;
            const blackIdx = this.fideIdToIndex.get(game.blackFideId)!;
            played.add(whiteIdx * this.playerCount + blackIdx);
        }

        // Double round-robin: each pair plays twice (once with each color)
        for (let i = 0; i < this.playerCount; i++) {
            for (let j = 0; j < this.playerCount; j++) {
                if (i === j) continue;

                const key = i * this.playerCount + j;
                if (!played.has(key)) {
                    // i plays white, j plays black
                    const prob = this.calculateWinProbability(this.ratings[i], this.ratings[j]);
                    this.pendingGames.push({
                        whiteIdx: i,
                        blackIdx: j,
                        whiteRating: this.ratings[i],
                        blackRating: this.ratings[j],
                        winProb: prob.win,
                        drawProb: prob.draw,
                    });
                }
            }
        }
    }

    private calculateWinProbability(whiteRating: number, blackRating: number) {
        const WHITE_ADVANTAGE_RATING = 35;
        const expectedWinWhite = 1 / (1 + Math.pow(10, (blackRating - whiteRating - WHITE_ADVANTAGE_RATING) / 400));

        const draw = drawProbability(whiteRating, blackRating);
        const win = expectedWinWhite * (1 - draw);
        const loss = (1 - expectedWinWhite) * (1 - draw);

        return { win, draw, loss };
    }

    public reset() {
        this.points.set(this.initialPoints);
    }

    public simulateLeftRounds(): number {
        this.reset();

        for (const game of this.pendingGames) {
            const rand = Math.random();

            if (rand < game.winProb) {
                this.points[game.whiteIdx] += 1;
            } else if (rand < game.winProb + game.drawProb) {
                this.points[game.whiteIdx] += 0.5;
                this.points[game.blackIdx] += 0.5;
            } else {
                this.points[game.blackIdx] += 1;
            }
        }

        let maxPoints = -1;
        let winnerIdx = 0;
        const tiedIndices: number[] = [];

        for (let i = 0; i < this.playerCount; i++) {
            if (this.points[i] > maxPoints) {
                maxPoints = this.points[i];
                tiedIndices.length = 0;
                tiedIndices.push(i);
            } else if (this.points[i] === maxPoints) {
                tiedIndices.push(i);
            }
        }

        if (tiedIndices.length === 1) {
            winnerIdx = tiedIndices[0];
        } else {
            winnerIdx = tiedIndices[Math.floor(Math.random() * tiedIndices.length)];
        }

        return this.fideIds[winnerIdx];
    }
}

// Worker execution
const { config, iterations } = workerData as { config: TournamentEncounterConfig, iterations: number };

const stats = new Map<number, number>();
for (const player of config.players) {
    stats.set(player.fideId, 0);
}

const table = new OptimizedEncounterTable(config);

for (let i = 0; i < iterations; i++) {
    const winnerId = table.simulateLeftRounds();
    stats.set(winnerId, stats.get(winnerId)! + 1);
}

// Send results back to main thread
const results: Record<number, number> = {};
for (const [fideId, wins] of stats.entries()) {
    results[fideId] = wins;
}

parentPort!.postMessage(results);
