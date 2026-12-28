// USD per million tokens, first-party API. Haiku's price is for prompts up to 100K.
export const models = {
  'claude-opus-5-6': { input: 4, output: 20 },
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
} as const;

export type Model = keyof typeof models;

export const cost = (model: Model, input: number, output: number) =>
  (input * models[model].input + output * models[model].output) / 1_000_000;
