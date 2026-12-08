/**
 * backend/test/magpie-client.test.js (CR-011 / ADR-17)
 *
 * Unit test untuk backend/src/providers/magpie-client.js dengan mock axios.get.
 */

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert');
const axios = require('axios');
const {
    MAGPIE_SEARCH_URL,
    searchWithMagpie,
    parseMagpieResponse
} = require('../src/providers/magpie-client.js');

describe('Magpie Data API Client Test Suite (CR-011)', () => {
    const originalGet = axios.get;
    const originalKey = process.env.MAGPIE_API_KEY;

    afterEach(() => {
        axios.get = originalGet;
        if (originalKey === undefined) {
            delete process.env.MAGPIE_API_KEY;
        } else {
            process.env.MAGPIE_API_KEY = originalKey;
        }
    });

    it('searchWithMagpie harus mengirim Authorization Bearer token dan memetakan field image ke imageUrl', async () => {
        let capturedUrl = '';
        let capturedConfig = null;

        axios.get = async (url, config) => {
            capturedUrl = url;
            capturedConfig = config;
            return {
                data: {
                    data: [
                        {
                            id: 'mgp-101',
                            title: 'ASUS Vivobook 14 A1404ZA i3 8GB',
                            price: 6299000,
                            url: 'https://www.tokopedia.com/asus/vivobook-14',
                            image: 'https://cdn.magpieiq.com/img/vivobook.jpg',
                            rating: 4.9,
                            shop_name: 'ASUS Official Store',
                            marketplace: 'tokopedia'
                        }
                    ]
                }
            };
        };

        process.env.MAGPIE_API_KEY = 'mgk_test_dummy_key';
        const results = await searchWithMagpie('tokopedia', 'ASUS Vivobook 14');

        assert.strictEqual(capturedUrl, MAGPIE_SEARCH_URL);
        assert.strictEqual(capturedConfig.headers.Authorization, 'Bearer mgk_test_dummy_key');
        assert.strictEqual(results.length, 1);
        assert.strictEqual(results[0].source, 'tokopedia');
        assert.strictEqual(results[0].provenance, 'magpie-data-api');
        assert.strictEqual(results[0].price, 6299000);
        assert.strictEqual(results[0].imageUrl, 'https://cdn.magpieiq.com/img/vivobook.jpg');
    });

    it('searchWithMagpie harus mengembalikan [] jika MAGPIE_API_KEY kosong atau request gagal', async () => {
        delete process.env.MAGPIE_API_KEY;
        assert.deepStrictEqual(await searchWithMagpie('tokopedia', 'laptop', { apiKey: '' }), []);

        axios.get = async () => {
            throw new Error('HTTP 503 Service Unavailable');
        };
        assert.deepStrictEqual(
            await searchWithMagpie('lazada', 'laptop', { apiKey: 'mgk_test_key' }),
            []
        );
    });

    it('parseMagpieResponse harus menangani respons tanpa data/items secara aman', () => {
        assert.deepStrictEqual(parseMagpieResponse('tokopedia', null), []);
        assert.deepStrictEqual(parseMagpieResponse('tokopedia', {}), []);
    });
});
