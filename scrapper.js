const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs').promises;

const BASE_URL = 'https://yuyu-tei.jp/sell/ws/s/search?search_word=ovl';

/**
 * Scrape one page
 */
async function scrapeCardsPage(url, processedUrls) {
    const response = await axios.get(url, {
        headers: {
            'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        },
        timeout: 10000
    });

    const $ = cheerio.load(response.data);
    const cards = [];

    $('a[href*="/sell/ws/card/"]').each((_, element) => {
        try {
            const $link = $(element);
            const href = $link.attr('href');
            if (!href) return;

            const urlMatch = href.match(/\/card\/([^/]+)\/(\d+)/);
            if (!urlMatch) return;

            const cardSet = urlMatch[1];
            const cardId = urlMatch[2];

            const fullUrl = href.startsWith('http')
                ? href
                : `https://yuyu-tei.jp${href}`;

            if (processedUrls.has(fullUrl)) return;

            /** -----------------------------
             * IMAGE ALT PARSING (SOURCE OF TRUTH)
             * Example:
             * "OVL/S62-048R RRR 慈悲深き純白の悪魔"
             * ------------------------------ */
            const imgAlt = $link.find('img').attr('alt');
            if (!imgAlt) return;

            // cardNumber rarity cardName
            const altMatch = imgAlt.match(
                /^(OVL\/[A-Za-z0-9\-]+)\s+([A-Z]{1,5}\+?)\s+(.+)$/
            );
            if (!altMatch) return;

            const cardNumber = altMatch[1];
            const rarity = altMatch[2];
            const cardName = altMatch[3];

            /** PRICE */
            const parentText = $link.parent().text();
            const priceMatch = parentText.match(/([\d,]+)\s*円/);
            const price = priceMatch
                ? parseInt(priceMatch[1].replace(/,/g, ''), 10)
                : null;

            processedUrls.add(fullUrl);

            cards.push({
                cardId,
                cardNumber,
                cardName,
                rarity,
                price,
                imageUrl: `https://card.yuyu-tei.jp/ws/front/${cardSet}/${cardId}.jpg`,
                url: fullUrl,
                scrapedAt: new Date().toISOString()
            });
        } catch (err) {
            console.error('Parse error:', err.message);
        }
    });

    return cards;
}

/**
 * Scrape all pages until empty
 */
async function scrapeAllPages() {
    const allCards = [];
    const processedUrls = new Set();

    let page = 1;

    while (true) {
        const url = page === 1 ? BASE_URL : `${BASE_URL}&page=${page}`;
        console.log(`Scraping page ${page}: ${url}`);

        const cards = await scrapeCardsPage(url, processedUrls);

        if (cards.length === 0) {
            console.log('No more cards found — stopping.');
            break;
        }

        console.log(`  → ${cards.length} cards`);
        allCards.push(...cards);
        page++;
    }

    return allCards;
}

/**
 * Save JSON
 */
async function saveToJSON(cards, filename = 'yuyu-tei-cards.json') {
    await fs.writeFile(filename, JSON.stringify(cards, null, 2), 'utf8');
}

/**
 * Save CSV
 */
async function saveToCSV(cards, filename = 'yuyu-tei-cards.csv') {
    const headers = [
        'cardId',
        'cardNumber',
        'cardName',
        'rarity',
        'price',
        'imageUrl',
        'url',
        'scrapedAt'
    ];

    const rows = [headers.join(',')];

    for (const card of cards) {
        rows.push(
            headers
                .map(h => {
                    const v = String(card[h] ?? '');
                    return v.includes(',') || v.includes('"')
                        ? `"${v.replace(/"/g, '""')}"`
                        : v;
                })
                .join(',')
        );
    }

    await fs.writeFile(filename, rows.join('\n'), 'utf8');
}

/**
 * MAIN
 */
async function main() {
    console.log('Starting Yu-Yu-Tei scraper...\n');

    const cards = await scrapeAllPages();

    console.log(`\n✅ Total cards scraped: ${cards.length}`);

    await saveToJSON(cards);
    await saveToCSV(cards);

    console.log('Output written to JSON and CSV.');
}

if (require.main === module) {
    main().catch(err => {
        console.error('❌ Error:', err.message);
        process.exit(1);
    });
}

module.exports = {
    scrapeAllPages
};
