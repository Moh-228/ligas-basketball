// Sends each photo to a model and keeps what it answered, with tokens and time.
// It never opens the files a person captured by hand (truth-*.csv).
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { csv, data, root } from './files.ts';
import { cost, models, type Model } from './models.ts';
import { Reading } from './schema.ts';

const { values } = parseArgs({
  options: {
    model: { type: 'string', default: 'claude-sonnet-5-6' },
    set: { type: 'string' },
    sheet: { type: 'string' },
    effort: { type: 'string', default: 'medium' },
    yes: { type: 'boolean', default: false },
  },
});
if (!(values.model in models)) throw new Error(`Modelos: ${Object.keys(models).join(', ')}`);
const model = values.model as Model;
const effort = values.effort as 'low' | 'medium' | 'high';

const sheets = csv('sheets.csv').filter(
  (s) => (!values.set || s.set === values.set) && (!values.sheet || s.sheet === values.sheet),
);
const roster = csv('roster.csv');

// A guess of 3,000 tokens in and 8,000 out per photo; the report has the real use.
const estimate = sheets.length * cost(model, 3_000, 8_000);
console.log(`${sheets.length} hojas con ${model}. Costo estimado: ${estimate.toFixed(2)} USD.`);
if (!values.yes) {
  console.log('No se envió nada. Repite el comando con --yes para hacerlo.');
  process.exit(0);
}

const client = new Anthropic();
const out = `${data}out/${model}-${effort}/`;
mkdirSync(out, { recursive: true });

for (const sheet of sheets) {
  const started = Date.now();
  const players = roster
    .filter((r) => r.sheet === sheet.sheet)
    .map((r) => `${r.side} ${r.number} ${r.name}`)
    .join('\n');
  try {
    const stream = client.messages.stream({
      model,
      max_tokens: 32_000,
      thinking: { type: 'adaptive' },
      output_config: { effort, format: zodOutputFormat(Reading) },
      system: readFileSync(`${root}templates/${sheet.format}.md`, 'utf8'),
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: readFileSync(`${data}photos/${sheet.sheet}.jpg`).toString('base64'),
              },
            },
            { type: 'text', text: `Registered players (side, number, name):\n${players}` },
          ],
        },
      ],
    });
    const message = await stream.finalMessage();
    if (message.stop_reason !== 'end_turn') {
      throw new Error(`sin respuesta utilizable: ${message.stop_reason}`);
    }
    const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    const reading = Reading.parse(JSON.parse(text));
    const { input_tokens, output_tokens } = message.usage;
    const spent = cost(model, input_tokens, output_tokens);
    const seconds = (Date.now() - started) / 1000;
    writeFileSync(
      `${out}${sheet.sheet}.json`,
      JSON.stringify({ reading, input_tokens, output_tokens, cost: spent, seconds }, null, 2),
    );
    console.log(`${sheet.sheet}: ${seconds.toFixed(0)} s, ${spent.toFixed(4)} USD`);
  } catch (error) {
    // Without credentials or credit every other sheet would fail the same way.
    if (error instanceof Anthropic.AuthenticationError) throw error;
    console.error(`${sheet.sheet}: ${error instanceof Error ? error.message : error}`);
  }
}
