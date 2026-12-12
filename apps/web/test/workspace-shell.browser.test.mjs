import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const repositoryRoot = resolve(import.meta.dirname, "../../..");
const webPort = 3000;
const apiPort = 3001;
const driverPort = 9515;
const webOrigin = `http://localhost:${webPort}`;
const driverOrigin = `http://127.0.0.1:${driverPort}`;
const workspaceId = "00000000-0000-4000-8000-000000000002";
const userId = "00000000-0000-4000-8000-000000000001";

function getChromeDriverPath() {
	const binaryName =
		process.platform === "win32" ? "chromedriver.exe" : "chromedriver";
	const candidates = [
		process.env.CHROMEDRIVER_PATH,
		process.env.CHROMEWEBDRIVER
			? resolve(process.env.CHROMEWEBDRIVER, binaryName)
			: undefined,
		"/usr/bin/chromedriver",
		"/usr/local/bin/chromedriver",
	].filter(Boolean);

	const executable = candidates.find((candidate) => existsSync(candidate));
	if (executable) return executable;

	const lookup = spawnSync(
		process.platform === "win32" ? "where.exe" : "which",
		[binaryName],
		{ encoding: "utf8" },
	);
	const pathFromLookup = lookup.stdout.trim().split(/\r?\n/)[0];
	if (lookup.status === 0 && pathFromLookup && existsSync(pathFromLookup)) {
		return pathFromLookup;
	}

	throw new Error(
		"ChromeDriver is required for the workspace shell browser check.",
	);
}

function startProcess(command, args, cwd) {
	const child = spawn(command, args, {
		cwd,
		detached: process.platform !== "win32",
		stdio: "ignore",
		windowsHide: true,
	});
	child.once("error", (error) => {
		child.spawnError = error;
	});
	return child;
}

async function stopProcess(child) {
	if (!child || child.pid === undefined || child.exitCode !== null) return;

	try {
		if (process.platform === "win32") {
			child.kill();
		} else {
			process.kill(-child.pid, "SIGTERM");
		}
	} catch {
		child.kill();
	}

	await Promise.race([
		new Promise((resolveExit) => child.once("exit", resolveExit)),
		delay(3000),
	]);

	if (child.exitCode === null) {
		try {
			if (process.platform === "win32") {
				child.kill("SIGKILL");
			} else {
				process.kill(-child.pid, "SIGKILL");
			}
		} catch {
			child.kill("SIGKILL");
		}
	}
}

async function waitFor(predicate, description, childProcesses = []) {
	for (let attempt = 0; attempt < 120; attempt += 1) {
		for (const child of childProcesses) {
			if (child.spawnError) {
				throw new Error(`${description} could not be started.`);
			}
			if (child.exitCode !== null) {
				throw new Error(`${description} stopped before it became ready.`);
			}
		}

		if (await predicate()) return;
		await delay(250);
	}

	throw new Error(`Timed out waiting for ${description}.`);
}

async function webdriverRequest(_sessionId, method, path, body) {
	const response = await fetch(`${driverOrigin}${path}`, {
		method,
		headers: body ? { "content-type": "application/json" } : undefined,
		body: body ? JSON.stringify(body) : undefined,
	});
	const payload = await response.json();

	if (!response.ok || payload.value?.error) {
		throw new Error(
			`ChromeDriver ${method} ${path} failed: ${payload.value?.message ?? response.statusText}`,
		);
	}

	return payload.value;
}

async function executeScript(sessionId, script) {
	return webdriverRequest(
		sessionId,
		"POST",
		`/session/${sessionId}/execute/sync`,
		{ script, args: [] },
	);
}

async function pressEnter(sessionId) {
	await webdriverRequest(sessionId, "POST", `/session/${sessionId}/actions`, {
		actions: [
			{
				type: "key",
				id: "keyboard",
				actions: [
					{ type: "keyDown", value: "\uE007" },
					{ type: "keyUp", value: "\uE007" },
				],
			},
		],
	});
}

function createMockApi() {
	let calendarEvents = [];
	const today = new Date();
	const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
	let financeTransactions = [
		{
			id: "finance-salary",
			workspaceId,
			type: "INCOME",
			amountCents: 5000,
			category: "Salary",
			transactionDate: todayKey,
			description: null,
			createdAt: today.toISOString(),
			updatedAt: today.toISOString(),
		},
	];
	let profileName = null;
	const profileUpdateRequests = [];
	const profilePhotoRequests = [];
	const profilePhotoReads = [];
	let profilePhoto = null;
	let signedIn = true;
	let workspace = { id: workspaceId, name: "Mock workspace" };
	const server = createServer(async (request, response) => {
		response.setHeader("Access-Control-Allow-Origin", webOrigin);
		response.setHeader("Access-Control-Allow-Credentials", "true");
		response.setHeader(
			"Access-Control-Allow-Methods",
			"GET, POST, PUT, PATCH, DELETE, OPTIONS",
		);
		response.setHeader("Access-Control-Allow-Headers", "content-type");
		response.setHeader("Vary", "Origin");

		if (request.method === "OPTIONS") {
			response.writeHead(204).end();
			return;
		}

		const url = new URL(request.url ?? "/", `http://localhost:${apiPort}`);
		let payload = [];
		let statusCode = 200;

		if (url.pathname === "/auth/profile/photo" && request.method === "GET") {
			if (!profilePhoto) {
				profilePhotoReads.push({ statusCode: 404 });
				response.writeHead(404).end();
				return;
			}
			profilePhotoReads.push({
				statusCode: 200,
				mediaType: profilePhoto.mediaType,
				byteLength: profilePhoto.bytes.length,
			});
			response
				.writeHead(200, {
					"content-type": profilePhoto.mediaType,
					"cache-control": "private, no-store",
					"x-content-type-options": "nosniff",
				})
				.end(profilePhoto.bytes);
			return;
		} else if (
			url.pathname === "/auth/profile/photo" &&
			request.method === "PUT"
		) {
			const chunks = [];
			for await (const chunk of request) chunks.push(chunk);
			const body = Buffer.concat(chunks);
			const contentType = request.headers["content-type"] ?? "";
			const boundary = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
			const boundaryValue = boundary?.[1] ?? boundary?.[2]?.trim();
			const separator = boundaryValue
				? Buffer.from(`\r\n--${boundaryValue}`)
				: undefined;
			const headerEnd = body.indexOf(Buffer.from("\r\n\r\n"));
			const partEnd = separator ? body.indexOf(separator, headerEnd + 4) : -1;
			const partHeaders =
				headerEnd >= 0 ? body.subarray(0, headerEnd).toString("latin1") : "";
			const mediaType = partHeaders.match(/content-type:\s*([^\r\n]+)/i)?.[1];
			if (headerEnd < 0 || partEnd < 0 || !mediaType) {
				statusCode = 400;
			} else {
				const bytes = body.subarray(headerEnd + 4, partEnd);
				profilePhoto = { bytes, mediaType };
			}
			profilePhotoRequests.push({
				method: "PUT",
				mediaType: mediaType ?? null,
				statusCode,
			});
			response.writeHead(statusCode).end();
			return;
		} else if (
			url.pathname === "/auth/profile/photo" &&
			request.method === "DELETE"
		) {
			profilePhoto = null;
			profilePhotoRequests.push({ method: "DELETE", statusCode: 204 });
			response.writeHead(204).end();
			return;
		} else if (url.pathname === "/auth/session") {
			if (!signedIn) statusCode = 401;
			payload = {
				id: userId,
				email: "browser-test@example.test",
				displayName: profileName,
			};
		} else if (url.pathname === "/auth/profile" && request.method === "PATCH") {
			let rawBody = "";
			for await (const chunk of request) rawBody += chunk;
			const requestedName = JSON.parse(rawBody).displayName;
			if (
				requestedName !== null &&
				(Array.from(requestedName).length < 1 ||
					Array.from(requestedName).length > 80)
			) {
				statusCode = 400;
				payload = { message: "Invalid display name." };
			} else {
				profileName = requestedName;
				payload = {
					id: userId,
					email: "browser-test@example.test",
					displayName: profileName,
				};
			}
			profileUpdateRequests.push({ requestedName, statusCode });
		} else if (url.pathname === "/workspaces") {
			if (request.method === "POST") {
				let body = "";
				for await (const chunk of request) body += chunk;
				workspace = { id: workspaceId, name: JSON.parse(body).name };
				payload = workspace;
				statusCode = 201;
			} else {
				payload = workspace ? [workspace] : [];
			}
		} else if (url.pathname === `/workspaces/${workspaceId}/events`) {
			if (request.method === "GET") {
				payload = calendarEvents;
			} else if (request.method === "POST") {
				let rawBody = "";
				for await (const chunk of request) rawBody += chunk;
				const body = JSON.parse(rawBody);
				payload = {
					id: `calendar-event-${Date.now()}`,
					workspaceId,
					...body,
					createdAt: new Date().toISOString(),
				};
				calendarEvents.push(payload);
				statusCode = 201;
			} else {
				statusCode = 405;
			}
		} else if (url.pathname.startsWith(`/workspaces/${workspaceId}/events/`)) {
			const eventId = url.pathname.split("/").at(-1);
			if (request.method === "DELETE") {
				calendarEvents = calendarEvents.filter((event) => event.id !== eventId);
				response.writeHead(204).end();
				return;
			}
			statusCode = 405;
		} else if (url.pathname.endsWith("/analytics/tasks")) {
			payload = {
				totalTasks: 0,
				countsByStatus: { TODO: 0, IN_PROGRESS: 0, DONE: 0 },
				completionRate: 0,
				overdueTasks: 0,
			};
		} else if (url.pathname.endsWith("/analytics/tasks/activity")) {
			const current = new Date();
			payload = Array.from({ length: 12 }, (_, index) => {
				const month = new Date(
					Date.UTC(
						current.getUTCFullYear(),
						current.getUTCMonth() - 11 + index,
						1,
					),
				);
				return {
					month: `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, "0")}`,
					createdTasks: 0,
				};
			});
		} else if (
			url.pathname === `/workspaces/${workspaceId}/finance/transactions`
		) {
			if (request.method === "GET") {
				payload = financeTransactions;
			} else if (request.method === "POST") {
				let rawBody = "";
				for await (const chunk of request) rawBody += chunk;
				const body = JSON.parse(rawBody);
				const timestamp = new Date().toISOString();
				payload = {
					id: `finance-${Date.now()}`,
					workspaceId,
					...body,
					createdAt: timestamp,
					updatedAt: timestamp,
				};
				financeTransactions.push(payload);
				statusCode = 201;
			} else {
				statusCode = 405;
			}
		} else if (
			url.pathname.startsWith(
				`/workspaces/${workspaceId}/finance/transactions/`,
			)
		) {
			const id = url.pathname.split("/").at(-1);
			const index = financeTransactions.findIndex((item) => item.id === id);
			if (index < 0) {
				statusCode = 404;
			} else if (request.method === "PATCH") {
				let rawBody = "";
				for await (const chunk of request) rawBody += chunk;
				const body = JSON.parse(rawBody);
				financeTransactions[index] = {
					...financeTransactions[index],
					...body,
					updatedAt: new Date().toISOString(),
				};
				payload = financeTransactions[index];
			} else if (request.method === "DELETE") {
				financeTransactions = financeTransactions.filter(
					(item) => item.id !== id,
				);
				response.writeHead(204).end();
				return;
			} else {
				statusCode = 405;
			}
		}

		response.writeHead(statusCode, { "content-type": "application/json" });
		response.end(JSON.stringify(payload));
	});

	server.profileUpdateRequests = profileUpdateRequests;
	server.profilePhotoRequests = profilePhotoRequests;
	server.profilePhotoReads = profilePhotoReads;
	server.getProfileName = () => profileName;
	server.getProfilePhoto = () => profilePhoto;
	server.setSignedIn = (value) => { signedIn = value; };
	server.clearWorkspace = () => { workspace = null; };
	return server;
}

test("workspace navigation stays at the viewport edge and remains usable across desktop and mobile sizes", {
	timeout: 120_000,
}, async () => {
	const nextBinCandidates = [
		resolve(repositoryRoot, "node_modules/next/dist/bin/next"),
		resolve(repositoryRoot, "apps/web/node_modules/next/dist/bin/next"),
	];
	const nextBin = nextBinCandidates.find((candidate) => existsSync(candidate));
	assert.ok(nextBin, "Next.js CLI should be installed by npm ci");

	const mockApi = createMockApi();
	await new Promise((resolveListen, reject) => {
		mockApi.once("error", reject);
		mockApi.listen(apiPort, "0.0.0.0", resolveListen);
	});

	let webServer;
	let chromeDriver;
	let sessionId;

	try {
		webServer = startProcess(
			process.execPath,
			[nextBin, "start", "--hostname", "0.0.0.0", "--port", String(webPort)],
			resolve(repositoryRoot, "apps/web"),
		);

		const chromeDriverPath = getChromeDriverPath();
		chromeDriver = startProcess(
			chromeDriverPath,
			[`--port=${driverPort}`],
			repositoryRoot,
		);

		await waitFor(
			async () => {
				try {
					const response = await fetch(webOrigin);
					return response.status === 200;
				} catch {
					return false;
				}
			},
			"Next.js production server",
			[webServer],
		);
		const webSecurityResponse = await fetch(webOrigin);
		assert.equal(webSecurityResponse.status, 200);
		for (const [name, value] of Object.entries({
			"x-content-type-options": "nosniff",
			"x-frame-options": "DENY",
			"referrer-policy": "strict-origin-when-cross-origin",
			"permissions-policy": "camera=(), microphone=(), geolocation=()",
		})) {
			assert.equal(webSecurityResponse.headers.get(name), value);
		}
		assert.equal(webSecurityResponse.headers.get("x-powered-by"), null);

		await waitFor(
			async () => {
				try {
					const response = await fetch(`${driverOrigin}/status`);
					return response.ok;
				} catch {
					return false;
				}
			},
			"ChromeDriver",
			[chromeDriver],
		);

		const session = await webdriverRequest(undefined, "POST", "/session", {
			capabilities: {
				alwaysMatch: {
					browserName: "chrome",
					"goog:chromeOptions": {
						args: ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage"],
					},
				},
			},
		});
		sessionId = session.sessionId;
		assert.ok(sessionId, "ChromeDriver should return a browser session");

		await webdriverRequest(sessionId, "POST", `/session/${sessionId}/url`, {
			url: webOrigin,
		});

		await waitFor(
			async () =>
				executeScript(
					sessionId,
					"return Boolean(document.querySelector('#workspace-sidebar') && document.querySelector('main') && document.querySelector('#workspace-sidebar button[aria-label=\"Ocultar menu lateral\"]'))",
				),
			"signed-in mock workspace shell",
			[webServer, chromeDriver],
		);
		await webdriverRequest(
			sessionId,
			"POST",
			`/session/${sessionId}/window/rect`,
			{ x: 0, y: 0, width: 1440, height: 900 },
		);
		await waitFor(
			async () =>
				(await executeScript(sessionId, "return window.innerWidth")) === 1440,
			"the profile flow desktop viewport",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"document.querySelector('#workspace-sidebar button[data-workspace-view=profile]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('#profile-display-name'))",
				)) === true,
			"the account profile view to open",
			[webServer, chromeDriver],
		);
		const portuguesePhotoLabel = await executeScript(
			sessionId,
			"return { heading: document.querySelector('h3')?.textContent.trim(), label: document.querySelector('#profile-photo-input')?.labels[0]?.textContent.trim() }",
		);
		assert.deepEqual(portuguesePhotoLabel, {
			heading: "Foto de perfil",
			label: "Escolher uma foto de perfil",
		});
		await executeScript(
			sessionId,
			"return (() => { const input = document.querySelector('#profile-display-name'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, 'Grace Hopper'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()",
		);
		await delay(50);
		await executeScript(
			sessionId,
			"document.querySelector('form').requestSubmit()",
		);
		for (let attempt = 0; attempt < 50; attempt += 1) {
			if (mockApi.profileUpdateRequests.length > 0) break;
			await delay(100);
		}
		assert.deepEqual(mockApi.profileUpdateRequests, [
			{ requestedName: "Grace Hopper", statusCode: 200 },
		]);
		assert.equal(mockApi.getProfileName(), "Grace Hopper");
		let profileSavedInUi = false;
		let profileUiState;
		for (let attempt = 0; attempt < 50; attempt += 1) {
			profileUiState = await executeScript(
				sessionId,
				"return { message: document.querySelector('[role=status]')?.textContent.trim(), sidebar: document.querySelector('#workspace-sidebar').innerText }",
			);
			profileSavedInUi =
				(profileUiState.message?.includes("Perfil atualizado.") ||
					profileUiState.message?.includes("Profile updated.")) &&
				profileUiState.sidebar.includes("Grace Hopper");
			if (profileSavedInUi) break;
			await delay(100);
		}
		assert.equal(
			profileSavedInUi,
			true,
			JSON.stringify({ profileUiState, profileName: mockApi.getProfileName() }),
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('#profile-photo-input') && !document.querySelector('#profile-photo-input').disabled)",
				)) === true,
			"the profile photo controls to become ready",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"return (() => { const input = document.querySelector('#profile-photo-input'); const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='), (character) => character.charCodeAt(0)); const file = new File([bytes], 'profile.png', { type: 'image/png' }); const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()",
		);
		await waitFor(
			async () =>
				mockApi.profilePhotoRequests.some((item) => item.method === "PUT"),
			"the profile photo upload to reach the API",
			[webServer, chromeDriver],
		);
		assert.deepEqual(mockApi.profilePhotoRequests[0], {
			method: "PUT",
			mediaType: "image/png",
			statusCode: 200,
		});
		assert.deepEqual(
			mockApi.getProfilePhoto().bytes,
			Buffer.from(
				"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
				"base64",
			),
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"const image = document.querySelector('[data-testid=profile-photo]'); return Boolean((image && image.complete) || document.querySelector('[role=alert]'))",
				)) === true,
			"the uploaded photo preview to appear",
			[webServer, chromeDriver],
		);
		const photoPreview = await executeScript(
			sessionId,
			"const image = document.querySelector('[data-testid=profile-photo]'); return { exists: Boolean(image), complete: image?.complete ?? false, naturalWidth: image?.naturalWidth ?? 0, naturalHeight: image?.naturalHeight ?? 0, sourceScheme: image?.src.split(':', 1)[0] ?? null, feedback: document.querySelector('[role=alert]')?.textContent.trim() ?? null }",
		);
		assert.equal(
			mockApi.profilePhotoReads.at(-1)?.statusCode,
			200,
			JSON.stringify({ photoPreview, reads: mockApi.profilePhotoReads }),
		);
		assert.deepEqual(
			{
				exists: photoPreview.exists,
				complete: photoPreview.complete,
				naturalWidth: photoPreview.naturalWidth,
				naturalHeight: photoPreview.naturalHeight,
				sourceScheme: photoPreview.sourceScheme,
				feedback: photoPreview.feedback,
			},
			{
				exists: true,
				complete: true,
				naturalWidth: 1,
				naturalHeight: 1,
				sourceScheme: "blob",
				feedback: null,
			},
			JSON.stringify({ photoPreview, reads: mockApi.profilePhotoReads }),
		);
		await executeScript(
			sessionId,
			"[...document.querySelectorAll('#workspace-sidebar button')].find((button) => button.textContent.trim() === 'EN').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#profile-display-name')?.labels[0]?.textContent.includes('Display name') && document.querySelector('#profile-photo-input')?.labels[0]?.textContent.trim() === 'Choose a profile photo'",
				)) === true,
			"the profile form to follow the English locale",
			[webServer, chromeDriver],
		);
		await webdriverRequest(
			sessionId,
			"POST",
			`/session/${sessionId}/refresh`,
			{},
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('#workspace-sidebar button[data-workspace-view=profile]'))",
				)) === true,
			"the workspace to reload after saving the profile",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"document.querySelector('#workspace-sidebar button[data-workspace-view=profile]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#profile-display-name')?.value === 'Grace Hopper' && Boolean(document.querySelector('[data-testid=profile-photo]')?.complete && document.querySelector('[data-testid=profile-photo]')?.naturalWidth === 1)",
				)) === true,
			"the saved profile name and photo to persist across a page reload",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"document.querySelector('[data-testid=profile-photo-remove]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('[aria-label=\"Confirm profile photo removal\"]'))",
				)) === true,
			"the localized profile photo confirmation to appear",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"[...document.querySelectorAll('[aria-label=\"Confirm profile photo removal\"] button')].find((button) => button.textContent.trim() === 'Remove photo').click()",
		);
		await waitFor(
			async () =>
				mockApi.profilePhotoRequests.some((item) => item.method === "DELETE"),
			"the profile photo removal to reach the API",
			[webServer, chromeDriver],
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return !document.querySelector('[data-testid=profile-photo]') && Boolean(document.querySelector('[data-testid=profile-photo-fallback]')) && document.querySelector('[role=status]')?.textContent.includes('removed')",
				)) === true,
			"the profile photo fallback to return after removal",
			[webServer, chromeDriver],
		);
		assert.equal(mockApi.getProfilePhoto(), null);
		await executeScript(
			sessionId,
			"[...document.querySelectorAll('#workspace-sidebar button')].find((button) => button.textContent.trim() === 'PT').click(); document.querySelector('#workspace-sidebar button[data-workspace-view=calendar]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('#workspace-sidebar button[data-workspace-view=calendar][aria-current=page]') && [...document.querySelectorAll('summary')].some((summary) => summary.textContent.includes('Agenda do espaço')))",
				)) === true,
			"the Brazilian Portuguese calendar view to open",
			[webServer, chromeDriver],
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('[data-calendar-date]'))",
				)) === true,
			"the calendar data to load",
			[webServer, chromeDriver],
		);
		const currentDate = await executeScript(
			sessionId,
			"return ({ month: new Date().getMonth(), year: new Date().getFullYear() })",
		);
		const newYearsDay = `${currentDate.year}-01-01`;
		const newYearsDaySelector = `[data-calendar-marker="${newYearsDay}"][data-marker-kind="holiday"]`;
		await executeScript(
			sessionId,
			"[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Mês').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('[data-calendar-weekday]')?.dataset.calendarWeekday === 'Dom'",
				)) === true,
			"Brazilian Portuguese month view to start on Sunday",
			[webServer, chromeDriver],
		);
		for (let month = currentDate.month; month > 0; month -= 1) {
			const previousTitle = await executeScript(
				sessionId,
				"return document.querySelector('h3[aria-live=polite]')?.textContent.trim()",
			);
			await executeScript(
				sessionId,
				"[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Anterior').click()",
			);
			await waitFor(
				async () =>
					(await executeScript(
						sessionId,
						`return document.querySelector('h3[aria-live=polite]')?.textContent.trim() !== ${JSON.stringify(previousTitle)}`,
					)) === true,
				"the calendar to navigate to the previous month",
				[webServer, chromeDriver],
			);
		}
		const calendarLocaleViews = [
			{
				locale: "pt-BR",
				labels: ["Dia", "Semana", "Mês"],
				kind: "Feriado nacional",
				name: "Confraternização Universal",
			},
			{
				locale: "en",
				labels: ["Day", "Week", "Month"],
				kind: "Federal holiday",
				name: "New Year's Day",
			},
		];
		for (const [localeIndex, calendarLocale] of calendarLocaleViews.entries()) {
			if (localeIndex === 1) {
				await executeScript(
					sessionId,
					"[...document.querySelectorAll('#workspace-sidebar button')].find((button) => button.textContent.trim() === 'EN').click()",
				);
				await waitFor(
					async () =>
						(await executeScript(
							sessionId,
							"return [...document.querySelectorAll('button')].some((button) => button.textContent.trim() === 'Day')",
						)) === true,
					"calendar controls to follow the English locale",
					[webServer, chromeDriver],
				);
			}
			for (const [modeIndex, label] of calendarLocale.labels.entries()) {
				await executeScript(
					sessionId,
					`[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === ${JSON.stringify(label)}).click()`,
				);
				await waitFor(
					async () =>
						(await executeScript(
							sessionId,
							`return Boolean(document.querySelector(${JSON.stringify(newYearsDaySelector)}))`,
						)) === true,
					`${calendarLocale.locale} ${label.toLowerCase()} view to show the New Year's Day marker`,
					[webServer, chromeDriver],
				);
				const marker = await executeScript(
					sessionId,
					`const item = document.querySelector(${JSON.stringify(newYearsDaySelector)}); return { label: item?.getAttribute('aria-label'), date: item?.closest('[data-calendar-date]')?.dataset.calendarDate, decoration: item?.closest('[data-calendar-date]')?.className, weekday: document.querySelector('[data-calendar-weekday]')?.dataset.calendarWeekday, firstDate: document.querySelector('[data-calendar-date]')?.dataset.calendarDate }`,
				);
				assert.ok(marker.label.includes(calendarLocale.name));
				assert.ok(marker.label.includes(calendarLocale.kind));
				assert.equal(marker.date, newYearsDay);
				assert.ok(marker.decoration.includes("bg-amber-50"));
				if (modeIndex === 2) {
					assert.equal(
						marker.weekday,
						calendarLocale.locale === "pt-BR" ? "Dom" : "Sun",
					);
				}
				if (modeIndex === 1) {
					assert.equal(
						new Date(`${marker.firstDate}T00:00:00Z`).getUTCDay(),
						0,
					);
				}
			}
		}
		await executeScript(
			sessionId,
			"[...document.querySelectorAll('#workspace-sidebar button')].find((button) => button.textContent.trim() === 'PT').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return [...document.querySelectorAll('button')].some((button) => button.textContent.trim() === 'M\u00eas')",
				)) === true,
			"the calendar controls to return to Portuguese",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'M\u00eas').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('[data-testid=calendar-selected-date-details]'))",
				)) === true,
			"the Portuguese month calendar details to appear",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Adicionar evento').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('#calendar-event-title'))",
				)) === true,
			"the calendar event form to open for a mobile content check",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"const input = document.querySelector('#calendar-event-title'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, 'A long event title for a narrow calendar screen'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#calendar-event-form').requestSubmit()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('[data-testid=calendar-selected-date-details]')?.textContent.includes('A long event title for a narrow calendar screen')",
				)) === true,
			"the created event to appear in the selected date details",
			[webServer, chromeDriver],
		);
		for (const width of [320, 375, 430]) {
			await webdriverRequest(
				sessionId,
				"POST",
				`/session/${sessionId}/window/rect`,
				{ x: 0, y: 0, width, height: 844 },
			);
			await waitFor(
				async () =>
					(await executeScript(sessionId, "return window.innerWidth")) ===
					width,
				`a ${width}px calendar viewport`,
				[webServer, chromeDriver],
			);
			await executeScript(
				sessionId,
				`document.querySelector('[data-calendar-date="${newYearsDay}"] [data-calendar-date-select]').click()`,
			);
			const narrowCalendar = await executeScript(
				sessionId,
				"const details = document.querySelector('[data-testid=calendar-selected-date-details]'); const day = document.querySelector('[data-calendar-date-select][aria-pressed=true]')?.closest('[data-calendar-date]'); const holidayIndicator = day?.querySelector('[data-calendar-compact-indicator=holiday]'); const eventIndicator = day?.querySelector('[data-calendar-compact-indicator=event]'); return { viewport: innerWidth, documentWidth: document.documentElement.scrollWidth, detailsDisplay: getComputedStyle(details).display, holidayText: details.querySelector('[data-calendar-detail-marker=holiday]')?.textContent, eventText: details.textContent, holidayIndicatorDisplay: getComputedStyle(holidayIndicator).display, eventIndicatorDisplay: getComputedStyle(eventIndicator).display, dayWidth: day?.getBoundingClientRect().width }",
			);
			assert.equal(narrowCalendar.viewport, width);
			assert.equal(narrowCalendar.documentWidth, width);
			assert.notEqual(narrowCalendar.detailsDisplay, "none");
			assert.ok(
				narrowCalendar.holidayText.includes(
					"Confraterniza\u00e7\u00e3o Universal",
				),
			);
			assert.ok(
				narrowCalendar.eventText.includes(
					"A long event title for a narrow calendar screen",
				),
			);
			assert.notEqual(narrowCalendar.holidayIndicatorDisplay, "none");
			assert.notEqual(narrowCalendar.eventIndicatorDisplay, "none");
			assert.ok(narrowCalendar.dayWidth < width / 5);
			for (const mode of ["Semana", "Dia"]) {
				await executeScript(
					sessionId,
					`[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === '${mode}').click()`,
				);
				const singleColumnCount = await executeScript(
					sessionId,
					"return getComputedStyle(document.querySelector('[data-testid=calendar-days]')).gridTemplateColumns.split(' ').length",
				);
				assert.equal(singleColumnCount, 1);
				assert.equal(
					await executeScript(
						sessionId,
						"return document.documentElement.scrollWidth === innerWidth",
					),
					true,
				);
			}
			await executeScript(
				sessionId,
				"[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'M\u00eas').click()",
			);
		}
		await webdriverRequest(
			sessionId,
			"POST",
			`/session/${sessionId}/window/rect`,
			{ x: 0, y: 0, width: 1440, height: 900 },
		);
		await waitFor(
			async () =>
				(await executeScript(sessionId, "return window.innerWidth")) === 1440,
			"the desktop viewport to be restored after narrow calendar checks",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"[...document.querySelectorAll('#workspace-sidebar button')].find((button) => button.textContent.trim() === 'PT').click(); document.querySelector('#workspace-sidebar button[data-workspace-view=home]').click()",
		);
		await executeScript(
			sessionId,
			"window.localStorage.removeItem('nexus.theme')",
		);
		await webdriverRequest(
			sessionId,
			"POST",
			`/session/${sessionId}/refresh`,
			{},
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('[data-testid=theme-toggle][aria-pressed]') && document.querySelector('#workspace-sidebar'))",
				)) === true,
			"the theme control to load without a saved preference",
			[webServer, chromeDriver],
		);
		const systemTheme = await executeScript(
			sessionId,
			"return ({ theme: document.documentElement.dataset.theme, system: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', saved: window.localStorage.getItem('nexus.theme') })",
		);
		assert.equal(systemTheme.theme, systemTheme.system);
		assert.equal(systemTheme.saved, null);

		const manuallySelectedTheme =
			systemTheme.theme === "dark" ? "light" : "dark";
		await executeScript(
			sessionId,
			"document.querySelector('[data-testid=theme-toggle]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					`return document.documentElement.dataset.theme === '${manuallySelectedTheme}' && localStorage.getItem('nexus.theme') === '${manuallySelectedTheme}'`,
				)) === true,
			"the manually selected theme to be applied and saved",
			[webServer, chromeDriver],
		);
		await webdriverRequest(
			sessionId,
			"POST",
			`/session/${sessionId}/refresh`,
			{},
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					`return document.documentElement.dataset.theme === '${manuallySelectedTheme}' && Boolean(document.querySelector('[data-testid=theme-toggle][aria-pressed]'))`,
				)) === true,
			"the manually selected theme to persist across reloads",
			[webServer, chromeDriver],
		);
		const persistedTheme = await executeScript(
			sessionId,
			"return ({ theme: document.documentElement.dataset.theme, system: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', pressed: document.querySelector('[data-testid=theme-toggle]').getAttribute('aria-pressed') })",
		);
		assert.equal(persistedTheme.theme, manuallySelectedTheme);
		assert.notEqual(persistedTheme.theme, persistedTheme.system);
		assert.equal(
			persistedTheme.pressed,
			String(manuallySelectedTheme === "dark"),
		);
		if (persistedTheme.theme !== "dark") {
			await executeScript(
				sessionId,
				"document.querySelector('[data-testid=theme-toggle]').click()",
			);
			await waitFor(
				async () =>
					(await executeScript(
						sessionId,
						"return document.documentElement.dataset.theme === 'dark'",
					)) === true,
				"the dark theme to be enabled for the cross-view browser checks",
				[webServer, chromeDriver],
			);
		}
		assert.deepEqual(
			await executeScript(
				sessionId,
				"return ({ visible: document.querySelector('[data-testid=theme-toggle]').textContent.trim(), label: document.querySelector('[data-testid=theme-toggle]').getAttribute('aria-label'), background: getComputedStyle(document.body).backgroundColor })",
			),
			{
				visible: "Tema escuro",
				label: "Ativar tema claro",
				background: "rgb(42, 39, 39)",
			},
		);

		for (const width of [1024, 1440, 2340]) {
			await webdriverRequest(
				sessionId,
				"POST",
				`/session/${sessionId}/window/rect`,
				{
					x: 0,
					y: 0,
					width,
					height: 1243,
				},
			);
			await waitFor(
				async () =>
					(await executeScript(sessionId, "return window.innerWidth")) ===
					width,
				`a ${width}px desktop viewport`,
				[webServer, chromeDriver],
			);
			await waitFor(
				async () =>
					(await executeScript(
						sessionId,
						"return document.querySelector('#workspace-sidebar').getBoundingClientRect().left",
					)) === 0,
				`the sidebar to settle at the edge of a ${width}px desktop viewport`,
				[webServer, chromeDriver],
			);

			const opened = await executeScript(
				sessionId,
				"return (() => { const rail = document.querySelector('#workspace-sidebar').getBoundingClientRect(); const main = document.querySelector('main').getBoundingClientRect(); return { viewport: innerWidth, viewportHeight: innerHeight, documentWidth: document.documentElement.scrollWidth, railLeft: rail.left, railTop: rail.top, railHeight: rail.height, mainLeft: main.left }; })()",
			);
			assert.equal(opened.viewport, width);
			assert.equal(opened.railLeft, 0);
			assert.equal(opened.railTop, 0);
			assert.equal(opened.railHeight, opened.viewportHeight);
			assert.equal(opened.mainLeft, 286);
			assert.equal(opened.documentWidth, opened.viewport);

			if (width === 1440) {
				await executeScript(
					sessionId,
					"document.querySelector('#workspace-sidebar button[data-workspace-view=finance]').click()",
				);
				await waitFor(
					async () =>
						(await executeScript(
							sessionId,
							"return Boolean(document.querySelector('#finance-transactions-title') && document.querySelector('[data-testid=finance-income-total]'))",
						)) === true,
					"the Finance screen to load in a desktop viewport",
					[webServer, chromeDriver],
				);
				const financeDesktop = await executeScript(
					sessionId,
					"return (() => { const ids = ['finance-income-total', 'finance-expenses-total', 'finance-balance-total']; const cards = ids.map((id) => document.querySelector('[data-testid=' + id + ']').parentElement.getBoundingClientRect()); return { width: document.documentElement.scrollWidth, cards: cards.map(({ left, top }) => ({ left, top })) }; })()",
				);
				assert.equal(financeDesktop.width, width);
				assert.equal(financeDesktop.cards.length, 3);
				assert.ok(financeDesktop.cards[0].left < financeDesktop.cards[1].left);
				assert.ok(financeDesktop.cards[1].left < financeDesktop.cards[2].left);
				assert.equal(
					new Set(financeDesktop.cards.map(({ top }) => top)).size,
					1,
				);
				await executeScript(
					sessionId,
					"document.querySelector('#workspace-sidebar button[data-workspace-view=home]').click()",
				);
				await waitFor(
					async () =>
						(await executeScript(
							sessionId,
							"return !document.querySelector('#finance-transactions-title')",
						)) === true,
					"the home screen to return after the desktop Finance check",
					[webServer, chromeDriver],
				);
			}

			if (width === 2340) {
				await executeScript(
					sessionId,
					"document.querySelector('main').scrollTop = 500",
				);
				await delay(100);
				const scroll = await executeScript(
					sessionId,
					"return ({ railTop: document.querySelector('#workspace-sidebar').getBoundingClientRect().top, mainScrollTop: document.querySelector('main').scrollTop })",
				);
				assert.equal(scroll.railTop, 0);
				assert.ok(scroll.mainScrollTop > 0);
			}

			await executeScript(
				sessionId,
				"document.querySelector('#workspace-sidebar button[aria-label=\"Ocultar menu lateral\"]').focus()",
			);
			await pressEnter(sessionId);
			await waitFor(
				async () =>
					(await executeScript(
						sessionId,
						"return getComputedStyle(document.querySelector('#workspace-sidebar')).visibility === 'hidden' && document.querySelector('main').getBoundingClientRect().left === 0",
					)) === true,
				"the sidebar to hide from its keyboard control",
				[webServer, chromeDriver],
			);

			const hidden = await executeScript(
				sessionId,
				"return (() => { const restore = document.querySelector('button[aria-label=\"Mostrar menu lateral\"]'); return { viewport: innerWidth, railVisibility: getComputedStyle(document.querySelector('#workspace-sidebar')).visibility, mainLeft: document.querySelector('main').getBoundingClientRect().left, restoreName: restore?.getAttribute('aria-label'), restoreLeft: restore?.getBoundingClientRect().left, restoreVisible: Boolean(restore && restore.getBoundingClientRect().width), documentWidth: document.documentElement.scrollWidth }; })()",
			);
			assert.equal(hidden.railVisibility, "hidden");
			assert.equal(hidden.mainLeft, 0);
			assert.equal(hidden.restoreName, "Mostrar menu lateral");
			assert.ok(hidden.restoreVisible);
			assert.ok(hidden.restoreLeft <= 20);
			assert.equal(hidden.documentWidth, hidden.viewport);

			await executeScript(
				sessionId,
				"document.querySelector('button[aria-label=\"Mostrar menu lateral\"]').focus()",
			);
			await pressEnter(sessionId);
			await waitFor(
				async () =>
					(await executeScript(
						sessionId,
						"return document.querySelector('#workspace-sidebar').getBoundingClientRect().left === 0 && document.querySelector('main').getBoundingClientRect().left === 286",
					)) === true,
				"the sidebar to restore from its keyboard control",
				[webServer, chromeDriver],
			);
			const restored = await executeScript(
				sessionId,
				"return ({ railLeft: document.querySelector('#workspace-sidebar').getBoundingClientRect().left, mainLeft: document.querySelector('main').getBoundingClientRect().left, documentWidth: document.documentElement.scrollWidth })",
			);
			assert.equal(restored.railLeft, 0);
			assert.equal(restored.mainLeft, 286);
			assert.equal(restored.documentWidth, width);
		}

		await webdriverRequest(
			sessionId,
			"POST",
			`/session/${sessionId}/window/rect`,
			{
				x: 0,
				y: 0,
				width: 390,
				height: 844,
			},
		);
		await waitFor(
			async () =>
				(await executeScript(sessionId, "return window.innerWidth")) === 390,
			"a 390px mobile viewport",
			[webServer, chromeDriver],
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#workspace-sidebar').getBoundingClientRect().left",
				)) < -100,
			"the closed mobile navigation to move off canvas",
			[webServer, chromeDriver],
		);

		const closedMobile = await executeScript(
			sessionId,
			"return ({ railLeft: document.querySelector('#workspace-sidebar').getBoundingClientRect().left, documentWidth: document.documentElement.scrollWidth })",
		);
		assert.ok(closedMobile.railLeft < -100);
		assert.equal(closedMobile.documentWidth, 390);

		await executeScript(
			sessionId,
			"document.querySelector('button[aria-label=\"Abrir navegação\"]').focus()",
		);
		await pressEnter(sessionId);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#workspace-sidebar').getBoundingClientRect().left",
				)) === 0,
			"mobile navigation to open at the viewport edge",
			[webServer, chromeDriver],
		);

		const openedMobile = await executeScript(
			sessionId,
			"return ({ railLeft: document.querySelector('#workspace-sidebar').getBoundingClientRect().left, backdrop: Boolean(document.querySelector('button.fixed[aria-label=\"Fechar navegação\"]:not(:disabled)')), documentWidth: document.documentElement.scrollWidth })",
		);
		assert.equal(openedMobile.railLeft, 0);
		assert.equal(openedMobile.backdrop, true);
		assert.equal(openedMobile.documentWidth, 390);

		await executeScript(
			sessionId,
			"document.querySelector('button.fixed[aria-label=\"Fechar navegação\"]:not(:disabled)').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#workspace-sidebar').getBoundingClientRect().left",
				)) < -100,
			"mobile navigation to close from the backdrop",
			[webServer, chromeDriver],
		);

		const closedFromBackdrop = await executeScript(
			sessionId,
			"return ({ railLeft: document.querySelector('#workspace-sidebar').getBoundingClientRect().left, backdrop: Boolean(document.querySelector('button.fixed[aria-label=\"Fechar navegação\"]:not(:disabled)')), documentWidth: document.documentElement.scrollWidth })",
		);
		assert.ok(closedFromBackdrop.railLeft < -100);
		assert.equal(closedFromBackdrop.backdrop, false);
		assert.equal(closedFromBackdrop.documentWidth, 390);

		await executeScript(
			sessionId,
			"document.querySelector('button[aria-label=\"Abrir navegação\"]').focus()",
		);
		await pressEnter(sessionId);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#workspace-sidebar').getBoundingClientRect().left",
				)) === 0,
			"mobile navigation to reopen",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"document.querySelector('#workspace-sidebar button[aria-label=\"Fechar navegação\"]').focus()",
		);
		await pressEnter(sessionId);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#workspace-sidebar').getBoundingClientRect().left",
				)) < -100,
			"mobile navigation to close from its button",
			[webServer, chromeDriver],
		);

		const closedFromButton = await executeScript(
			sessionId,
			"return ({ railLeft: document.querySelector('#workspace-sidebar').getBoundingClientRect().left, documentWidth: document.documentElement.scrollWidth })",
		);
		assert.ok(closedFromButton.railLeft < -100);
		assert.equal(closedFromButton.documentWidth, 390);

		await executeScript(
			sessionId,
			"document.querySelector('main button[aria-controls=\"workspace-sidebar\"]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#workspace-sidebar').getBoundingClientRect().left === 0",
				)) === true,
			"the mobile sidebar before opening Finance",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"document.querySelector('#workspace-sidebar button[data-workspace-view=finance]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('#finance-transactions-title') && document.querySelector('[data-testid=finance-income-total]'))",
				)) === true,
			"the Finance screen to load in the mobile viewport",
			[webServer, chromeDriver],
		);
		assert.equal(
			await executeScript(
				sessionId,
				"return document.documentElement.scrollWidth === 390",
			),
			true,
		);
		assert.equal(
			await executeScript(
				sessionId,
				"return document.querySelector('[data-testid=finance-income-total]').textContent.replaceAll('\\u00a0', ' ')",
			),
			"R$ 50,00",
		);

		await executeScript(
			sessionId,
			"document.querySelector('[data-testid=finance-new-transaction]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('#finance-amount'))",
				)) === true,
			"the finance entry form to open",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"return (() => { const set = (selector, value) => { const element = document.querySelector(selector); const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value').set; setter.call(element, value); element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); }; set('#finance-amount', '1250,34'); set('#finance-category', 'Market'); set('#finance-description', 'Weekly food'); document.querySelector('form').requestSubmit(); return true; })()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.body.innerText.includes('Market') && document.querySelector('[data-testid=finance-expenses-total]').textContent.includes('1.250,34')",
				)) === true,
			"the saved expense and monthly summary to appear",
			[webServer, chromeDriver],
		);

		await executeScript(
			sessionId,
			"[...document.querySelectorAll('li')].find((item) => item.innerText.includes('Market')).querySelector('button').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#finance-amount')?.value === '1.250,34'",
				)) === true,
			"the finance edit form to open",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"return (() => { const input = document.querySelector('#finance-amount'); const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set; setter.call(input, '15,00'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); const category = document.querySelector('#finance-category'); const categorySetter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(category), 'value').set; categorySetter.call(category, 'Groceries'); category.dispatchEvent(new Event('input', { bubbles: true })); category.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('form').requestSubmit(); return true; })()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.body.innerText.includes('Groceries') && document.querySelector('[data-testid=finance-expenses-total]').textContent.includes('15,00')",
				)) === true,
			"the edited transaction and revised total to appear",
			[webServer, chromeDriver],
		);

		await executeScript(
			sessionId,
			"return (() => { const row = [...document.querySelectorAll('li')].find((item) => item.innerText.includes('Groceries')); row.querySelector('button[aria-haspopup=dialog]').click(); return true; })()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('dialog[role=alertdialog][open]'))",
				)) === true,
			"the finance deletion confirmation to open",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"document.querySelector('dialog[role=alertdialog] button:last-child').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return !document.body.innerText.includes('Groceries') && document.querySelector('[data-testid=finance-expenses-total]').textContent.includes('0,00')",
				)) === true,
			"the deleted transaction to disappear and monthly totals to reset",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"[...document.querySelectorAll('li')].find((item) => item.innerText.includes('Salary')).querySelector('button[aria-haspopup=dialog]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('dialog[role=alertdialog][open]'))",
				)) === true,
			"the seeded transaction deletion confirmation to open",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"document.querySelector('dialog[role=alertdialog] button:last-child').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return Boolean(document.querySelector('[data-testid=finance-empty-state]')) && document.querySelector('[data-testid=finance-income-total]').textContent.includes('0,00')",
				)) === true,
			"the empty Finance state to appear after the last transaction is deleted",
			[webServer, chromeDriver],
		);

		await executeScript(
			sessionId,
			"document.querySelector('main button[aria-controls=\"workspace-sidebar\"]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#workspace-sidebar').getBoundingClientRect().left === 0",
				)) === true,
			"the mobile sidebar before changing locale",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"[...document.querySelectorAll('#workspace-sidebar fieldset button')].find((button) => button.textContent.trim() === 'EN').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.body.innerText.includes('Income this month')",
				)) === true,
			"finance labels to follow English locale",
			[webServer, chromeDriver],
		);
		assert.deepEqual(
			await executeScript(
				sessionId,
				"return ({ visible: document.querySelector('[data-testid=theme-toggle]').textContent.trim(), label: document.querySelector('[data-testid=theme-toggle]').getAttribute('aria-label') })",
			),
			{ visible: "Dark theme", label: "Switch to light theme" },
		);
		await executeScript(
			sessionId,
			"document.querySelector('#workspace-sidebar button[aria-label*=\"Close navigation\"]').click()",
		);
		await waitFor(
			async () =>
				(await executeScript(
					sessionId,
					"return document.querySelector('#workspace-sidebar').getBoundingClientRect().left < -100",
				)) === true,
			"the mobile sidebar to close after changing locale",
			[webServer, chromeDriver],
		);
		assert.equal(
			await executeScript(
				sessionId,
				"return document.documentElement.scrollWidth === 390",
			),
			true,
		);

		mockApi.setSignedIn(false);
		await webdriverRequest(sessionId, "POST", `/session/${sessionId}/url`, { url: webOrigin });
		await waitFor(
			async () => await executeScript(sessionId, "return Boolean(document.querySelector('#email'))"),
			"the signed-out landing screen",
			[webServer, chromeDriver],
		);
		assert.equal(await executeScript(sessionId, "return document.title"), "Unfoldd");
		assert.equal(
			await executeScript(
				sessionId,
				"return getComputedStyle(document.querySelector('main header [role=img][aria-label=Unfoldd]')).maskImage.includes('unfoldd-wordmark.png')",
			),
			true,
		);
		for (const theme of ["light", "dark"]) {
			await executeScript(sessionId, `document.documentElement.dataset.theme = "${theme}";`);
			await waitFor(
				async () => await executeScript(
					sessionId,
					"const color = getComputedStyle(document.querySelector('main')).color; return ['#auth-heading', 'header button[aria-pressed=true]'].every((selector) => getComputedStyle(document.querySelector(selector)).color === color);",
				),
				`the form title and selected language to use the ${theme} foreground`,
				[webServer, chromeDriver],
			);
			assert.equal(
				await executeScript(sessionId, "return getComputedStyle(document.querySelector('main')).backgroundColor"),
				theme === "light" ? "rgb(255, 250, 244)" : "rgb(42, 39, 39)",
			);
			assert.deepEqual(
				await executeScript(sessionId, "const intro = document.querySelector('.brand-intro'); return { title: getComputedStyle(intro.querySelector('h1')).color, panel: getComputedStyle(intro).backgroundColor, accent: getComputedStyle(intro, '::after').backgroundColor };"),
				{ title: "rgb(255, 250, 244)", panel: "rgb(23, 76, 78)", accent: theme === "light" ? "rgb(48, 133, 137)" : "rgb(69, 183, 188)" },
			);
		}

		mockApi.setSignedIn(true);
		mockApi.clearWorkspace();
		await webdriverRequest(sessionId, "POST", `/session/${sessionId}/url`, { url: webOrigin });
		await waitFor(
			async () => await executeScript(sessionId, "return Boolean(document.querySelector('#workspace-name'))"),
			"the initial workspace form",
			[webServer, chromeDriver],
		);
		await executeScript(
			sessionId,
			"const field = document.querySelector('#workspace-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'Personal space'); field.dispatchEvent(new Event('input', { bubbles: true }));",
		);
		await executeScript(sessionId, "document.querySelector('#workspace-name').form.requestSubmit()");
		await waitFor(
			async () => await executeScript(sessionId, "return document.querySelector('#workspace-select option:checked')?.textContent === 'Personal space' && Boolean(document.querySelector('#project-name')) && document.body.textContent.includes('Enter a name below to create your first project.')"),
			"Projects to open with guidance and an empty project list after workspace creation",
			[webServer, chromeDriver],
		);
	} finally {
		if (sessionId) {
			await webdriverRequest(
				sessionId,
				"DELETE",
				`/session/${sessionId}`,
			).catch(() => {});
		}
		await stopProcess(chromeDriver);
		await stopProcess(webServer);
		await new Promise((resolveClose) => mockApi.close(resolveClose));
	}
});
