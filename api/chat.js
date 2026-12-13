
const SYSTEM_PROMPT = `
Kamu adalah BNZEE AI, asisten AI pribadi.
Jawab menggunakan bahasa yang mudah dipahami.
Bantu pengguna belajar, coding, analisis,
menulis, dan menyelesaikan masalah.
Jika membuat kode, berikan kode yang lengkap.
`;

async function gemini(messages) {
  const key = process.env.GEMINI_API_KEY;

  if (!key) throw new Error("Gemini API key belum tersedia");

  const contents = messages.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }]
  }));

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_PROMPT }]
        },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2048
        }
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || "Gemini gagal");
  }

  const answer = data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("");

  if (!answer) throw new Error("Jawaban Gemini kosong");

  return answer;
}

async function groq(messages) {
  const key = process.env.GROQ_API_KEY;

  if (!key) throw new Error("Groq API key belum tersedia");

  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          ...messages
        ],
        temperature: 0.7,
        max_tokens: 2048
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || "Groq gagal");
  }

  return data.choices[0].message.content;
}

async function openai(messages) {
  const key = process.env.OPENAI_API_KEY;

  if (!key) throw new Error("OpenAI API key belum tersedia");

  const response = await fetch(
    "https://api.openai.com/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          ...messages
        ],
        temperature: 0.7,
        max_tokens: 2048
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || "OpenAI gagal");
  }

  return data.choices[0].message.content;
}

export default async function handler(req) {
  const headers = {
    "Content-Type": "application/json"
  };

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Method tidak diizinkan" }),
      { status: 405, headers }
    );
  }

  try {
    const body = await req.json();

    if (!Array.isArray(body.messages) ||
        body.messages.length === 0 ||
        body.messages.length > 30) {
      return new Response(
        JSON.stringify({ error: "Pesan tidak valid" }),
        { status: 400, headers }
      );
    }

    const messages = body.messages
      .filter(m =>
        m &&
        ["user", "assistant"].includes(m.role) &&
        typeof m.content === "string"
      )
      .map(m => ({
        role: m.role,
        content: m.content.slice(0, 12000)
      }));

    const providers = [
      ["Groq", groq],
      ["Gemini", gemini],
      ["OpenAI", openai]
    ];

    const errors = [];

    for (const [name, provider] of providers) {
      try {
        const answer = await provider(messages);

        return new Response(
          JSON.stringify({
            answer,
            provider: name
          }),
          { status: 200, headers }
        );

      } catch (error) {
        errors.push(name + ": " + error.message);
      }
    }

    return new Response(
      JSON.stringify({
        error: "Semua provider gagal.",
        details: errors
      }),
      { status: 503, headers }
    );

  } catch (error) {
    return new Response(
      JSON.stringify({
        error: "Kesalahan server."
      }),
      { status: 500, headers }
    );
  }
}
