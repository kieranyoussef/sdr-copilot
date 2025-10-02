import OpenAI from "openai";
import dotenv from "dotenv";

// Load your API key from .env file
dotenv.config();
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function run() {
  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      { role: "system", content: "You are a helpful SDR assistant." },
      { role: "user", content: "Summarise what Monzo (a UK bank) does in 3 bullet points." }
    ]
  });

  console.log(response.choices[0].message.content);
}

run();
