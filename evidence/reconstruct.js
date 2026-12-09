import { identity } from './source.js';
import { measurement, publicNumbers } from './measure.js';
import { verify } from './contract.js';

export function reconstruct(data,packet) {
  const selection=packet.numbers.selection;
  const archive={sources:{}};
  const rows=[];
  for(const ref of packet.numbers.references) {
    const id=identity(ref.site,selection.metric,ref.period);
    const historical=data.sources[id]?.find(row=>row.revision===ref.revision&&row.document===ref.document);
    verify(historical,'unresolved-reference','无法找回当时采用的来源 '+id,500);
    archive.sources[id]=[historical];
    rows.push({site:ref.site,period:ref.period,
      revision:ref.revision,document:ref.document,numerator:historical.numerator,
      denominator:historical.denominator,summary:historical.summary,recorded:historical.at});
  }
  const measured=measurement(archive,selection);
  const regenerated=publicNumbers(measured);
  const identical=JSON.stringify(regenerated)===JSON.stringify(packet.numbers)
    &&measured.fingerprint===packet.fingerprint;
  return {id:packet.id,release:packet.release,identical,rows,
    current:regenerated.current,former:regenerated.former,exactChange:regenerated.exactChange};
}
