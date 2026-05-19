export default async function handler(req, res) {
    // Enable CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    if (req.method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }

    const apiKey = process.env.GOOGLE_SHEETS_API_KEY;
    const spreadsheetId = process.env.SPREADSHEET_ID;

    if (!apiKey || !spreadsheetId) {
        res.status(500).json({ error: 'Missing environment variables' });
        return;
    }

    try {
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/List%201?key=${apiKey}`;

        const response = await fetch(url);

        if (!response.ok) {
            const errorData = await response.json();
            console.error('Google Sheets API error:', errorData);
            res.status(response.status).json({
                error: 'Failed to fetch data from Google Sheets',
                details: errorData
            });
            return;
        }

        const data = await response.json();
        const rows = data.values || [];

        if (rows.length === 0) {
            res.status(200).json([]);
            return;
        }

        // Extract headers from first row
        const headers = rows[0];

        // Map remaining rows to objects
        const items = rows.slice(1).map((row, index) => {
            const item = { _index: index };
            headers.forEach((header, i) => {
                const value = row[i];
                item[header] = value !== undefined && value !== '' ? value : null;
            });
            return item;
        });

        res.status(200).json(items);
    } catch (error) {
        console.error('Error fetching from Google Sheets:', error);
        res.status(500).json({
            error: 'Internal server error',
            message: error.message
        });
    }
}
