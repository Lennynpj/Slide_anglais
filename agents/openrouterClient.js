import OpenAI from "openai";

export const openrouter = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY,
  defaultHeaders: {
    "HTTP-Referer": "http://localhost:3000",
    "X-Title": "Prompt Optimizer"
  }
});

export async function callAgent(model, systemPrompt, userContent, useJson = false) {
  const options = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user",   content: userContent }
    ]
  };

  if (useJson) {
    options.response_format = { type: "json_object" };
  }

  const res = await openrouter.chat.completions.create(options);
  return res.choices[0].message.content;
}
