export default async function handler(req, res) {
    // Enable CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }

    const groqApiKey = process.env.GROQ_API_KEY;

    if (!groqApiKey) {
        res.status(500).json({ error: 'Missing GROQ_API_KEY environment variable' });
        return;
    }

    const { query, items } = req.body;

    if (!query || !Array.isArray(items)) {
        res.status(400).json({ error: 'Missing query or items in request body' });
        return;
    }

    const systemPrompt = `Jsi asistent pro hledání IT vybavení. Dostaneš seznam položek ze skladu a dotaz uživatele v češtině. Vrať POUZE JSON pole indexů (čísel) položek které jsou relevantní pro dotaz, seřazené od nejrelevantnější. Vrať pouze pole čísel, žádný jiný text. Příklad: [2, 0, 5]`;

    // Prepare items for the AI (limit to prevent token overflow)
    const itemsForAI = items.slice(0, 100).map((item, idx) => ({
        index: idx,
        name: item['Název'] || '',
        category: item['Kategorie'] || '',
        location: item['Umístění'] || '',
        note: item['Poznámka'] || ''
    }));

    const userMessage = `Dotaz uživatele: "${query}"

Seznam položek (každá má index, název, kategorii, umístění, poznámku):
${JSON.stringify(itemsForAI, null, 2)}

Vrať pouze JSON pole indexů relevantních položek seřazených od nejrelevantnější. Například: [5, 2, 8, 1]`;

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);

        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${groqApiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: 'llama-3.3-70b-versatile',
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userMessage }
                ],
                temperature: 0.1,
                max_tokens: 500
            }),
            signal: controller.signal
        });

        clearTimeout(timeoutId);

        // Handle rate limit
        if (response.status === 429) {
            res.status(429).json({ error: 'rate_limit' });
            return;
        }

        if (!response.ok) {
            const errorData = await response.json();
            console.error('Groq API error:', errorData);
            res.status(response.status).json({
                error: 'Groq API error',
                details: errorData
            });
            return;
        }

        const data = await response.json();
        const aiResponse = data.choices?.[0]?.message?.content || '';

        // Extract JSON array from response
        let indices = [];
        try {
            // Try to find JSON array in the response
            const jsonMatch = aiResponse.match(/\[[\s\d,]+\]/);
            if (jsonMatch) {
                indices = JSON.parse(jsonMatch[0]);
            } else {
                // Fallback: try to parse the whole response
                indices = JSON.parse(aiResponse);
            }

            // Validate it's an array of numbers
            if (!Array.isArray(indices) || !indices.every(i => typeof i === 'number')) {
                throw new Error('Invalid response format');
            }
        } catch (parseError) {
            console.error('Failed to parse AI response:', aiResponse);
            // Return empty array if parsing fails
            indices = [];
        }

        res.status(200).json({ indices });
    } catch (error) {
        if (error.name === 'AbortError') {
            res.status(504).json({ error: 'timeout' });
            return;
        }

        console.error('Error calling Groq API:', error);
        res.status(500).json({
            error: 'Internal server error',
            message: error.message
        });
    }
}
