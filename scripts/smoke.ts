import { createPhoenixData } from "../src/lib/phoenix";
import { riskEngine } from "../src/lib/risk";

const wallet = process.argv[2] ?? "BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA";
const symbols = (process.argv[3] ?? "ORCL,AVGO,NVDA,CRM,GOLD").split(",");

async function main() {
const data = createPhoenixData();
const positions = (await data.loadPositions(wallet)).filter((p) => symbols.includes(p.symbol));
console.log(`${positions.length} positions for ${symbols.join(",")}`);

for (const p of positions) {
  const catalysts = await data.loadCatalysts(p.symbol, 14);
  const next = catalysts[0];
  if (!next) {
    console.log(`${p.symbol}: no catalyst in 14 days`);
    continue;
  }
  const stats = await data.loadGapStats(p.symbol, next.kind);
  const a = riskEngine.assessRisk(p, next, stats);
  console.log(`\n${p.symbol} size ${p.size} mark ${p.markPrice} liq ${p.liquidationPrice} lev ${p.leverage.toFixed(1)}`);
  console.log(`  next: ${next.label} ${next.startsAt} (${catalysts.length} in 14d)`);
  console.log(`  stats: ${stats.samples} samples, p90 ${(stats.p90 * 100).toFixed(1)}%, max ${(stats.max * 100).toFixed(1)}%`);
  console.log(`  level ${a.level}, distance ${a.distanceToLiq === null ? "n/a" : (a.distanceToLiq * 100).toFixed(1) + "%"}, hit ${a.historicalHitRate}`);
  for (const r of a.reasons) console.log(`   - ${r}`);
  for (const f of riskEngine.fixPlans(a)) console.log(`   fix: ${f.description}`);
}
}

main();
