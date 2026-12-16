// The tokens the page links (`src/server.ts`, `pageAssets`): the brand's tokens answer 200 with its content type, to
// anyone (the page loads signed out and signs in after), and the page links them before its own stylesheets. p4 serves
// no font package: font requests fall through to the page's HTML instead of a font asset.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@smart-bot/p4/v1";
import { type TestServer, testServer } from "@smart-bot/p4/v1/testing";

describe("the page's tokens", () => {
	let t: TestServer;
	before(async () => {
		t = await testServer({}, context);
	});
	after(() => t.close(context));

	/** `path` fetched without a sign-in. */
	const get = (path: string) => fetch(`http://127.0.0.1:${t.port}${path}`);

	// An address the base serves no file at answers the page itself, so "not served" is the page's HTML.
	it("serves no external fonts", async () => {
		for (const path of ["/fonts/app/ui.css", "/fonts/app/ui.woff2", "/fonts/app/licenses.txt"]) {
			const answer = await get(path);
			assert.equal(answer.headers.get("content-type"), "text/html; charset=utf-8", path);
			await answer.body?.cancel();
		}
	});

	it("serves the brand's tokens", async () => {
		const tokens = await get("/tokens.css");
		assert.equal(tokens.status, 200);
		assert.equal(tokens.headers.get("content-type"), "text/css; charset=utf-8");
		assert.match(await tokens.text(), /--semantic-color-background-canvas:/);
	});

	it("links its tokens in the page before its own stylesheets", async () => {
		const page = await get("/");
		assert.equal(page.status, 200);
		const html = await page.text();
		const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((match) => match[1]);
		assert.deepEqual(links.slice(0, 1), ["/tokens.css"]);
		assert.ok(links.length > 1, "the page's own stylesheets follow");
		assert.ok(!html.includes("/fonts/"));
		assert.ok(html.includes('<div id="root"></div>'));
	});
});
