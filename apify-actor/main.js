// Apify Actor: Voice Browser automation with world model assisted CAPTCHA solving
import { Actor } from 'apify';
import { PuppeteerCrawler, Dataset } from 'crawlee';
import axios from 'axios';

await Actor.init();

const input = (await Actor.getInput()) ?? {};
const {
    task = 'navigate',
    startUrl,
    query = null,
    target = null,
    formData = null,
    worldModelUrl = null,
    stackAIWebhook = null,
    maxDepth = 3,
    rawCommand = null,
    intent = null,
    metadata = {}
} = input;

if (!startUrl) {
    throw new Error('startUrl is required for the actor to begin crawling.');
}

const stats = {
    pagesVisited: 0,
    captchasSolved: 0,
    captchasFailed: 0,
    actionsPerformed: 0,
    dataExtracted: 0,
    startedAt: new Date().toISOString(),
    completedAt: null
};

function emitEvent(event, payload = {}) {
    console.log(`[EVENT] ${JSON.stringify({ event, ...payload })}`);
}

function logInfo(message) {
    console.log(`[INFO] ${message}`);
}

function logWarn(message) {
    console.warn(`[WARN] ${message}`);
}

function logError(message) {
    console.error(`[ERROR] ${message}`);
}

emitEvent('status', { message: 'Voice browser actor started', animation: 'processing' });
logInfo(`Task: ${task}`);
logInfo(`Start URL: ${startUrl}`);
if (query) logInfo(`Query: ${query}`);
if (target) logInfo(`Target: ${target}`);
if (rawCommand) logInfo(`Raw command: ${rawCommand}`);

async function detectCaptcha(page) {
    const selectors = [
        'iframe[src*="recaptcha"]',
        'iframe[src*="hcaptcha"]',
        'iframe[src*="captcha"]',
        '[class*="captcha"]',
        '[id*="captcha"]',
        '.g-recaptcha',
        '[data-sitekey]',
        'img[alt*="captcha" i]'
    ];

    for (const selector of selectors) {
        try {
            const element = await page.$(selector);
            if (element) {
                const boundingBox = await element.boundingBox();
                const type = detectCaptchaType(selector);
                emitEvent('captcha_detected', {
                    message: `Detected ${type} CAPTCHA`,
                    captchaType: type
                });
                return {
                    detected: true,
                    type,
                    element,
                    boundingBox,
                    selector
                };
            }
        } catch (error) {
            logWarn(`Captcha selector check failed (${selector}): ${error.message}`);
        }
    }

    return { detected: false };
}

function detectCaptchaType(selector) {
    const lower = selector.toLowerCase();
    if (lower.includes('recaptcha')) return 'recaptcha';
    if (lower.includes('hcaptcha')) return 'hcaptcha';
    if (lower.includes('rotate') || lower.includes('rotation')) return 'rotation';
    if (lower.includes('slide')) return 'slider';
    return 'unknown';
}

async function solveCaptchaWithWorldModel(page, captchaInfo) {
    if (!worldModelUrl) {
        emitEvent('captcha_solved', {
            message: 'World model URL not configured; skipping CAPTCHA.',
            success: false
        });
        stats.captchasFailed += 1;
        return { success: false, error: 'WORLD_MODEL_URL missing' };
    }

    try {
        let screenshot;
        if (captchaInfo.boundingBox) {
            screenshot = await page.screenshot({
                clip: captchaInfo.boundingBox,
                encoding: 'base64'
            });
        } else {
            screenshot = await page.screenshot({ encoding: 'base64' });
        }

        emitEvent('captcha_progress', {
            message: 'Sending CAPTCHA to world model',
            captchaType: captchaInfo.type
        });

        const response = await axios.post(
            `${worldModelUrl}/solve_captcha`,
            {
                screenshot,
                type: captchaInfo.type
            },
            { timeout: 45000 }
        );

        const solution = response.data ?? {};
        logInfo(`World model response: ${JSON.stringify(solution)}`);

        await executeCaptchaSolution(page, captchaInfo, solution);

        emitEvent('captcha_solved', {
            message: 'CAPTCHA solved by world model',
            success: true,
            confidence: solution.confidence ?? null
        });

        stats.captchasSolved += 1;
        return { success: true, solution };
    } catch (error) {
        logError(`CAPTCHA solving failed: ${error.message}`);
        emitEvent('captcha_solved', {
            message: `CAPTCHA solving failed: ${error.message}`,
            success: false
        });
        stats.captchasFailed += 1;
        return { success: false, error: error.message };
    }
}

async function executeCaptchaSolution(page, captchaInfo, solution) {
    const action = solution.action ?? captchaInfo.type;

    switch (action) {
        case 'rotation':
        case 'rotate': {
            const angle = Number(solution.angle ?? solution.value ?? 0);
            emitEvent('captcha_action', {
                message: `Rotating puzzle by ${angle} degrees`,
                angle
            });
            await rotateCaptcha(page, captchaInfo, angle);
            break;
        }
        case 'click': {
            emitEvent('captcha_action', {
                message: 'Clicking CAPTCHA element'
            });
            await captchaInfo.element?.click();
            break;
        }
        default: {
            emitEvent('captcha_action', {
                message: 'Submitting CAPTCHA response via keyboard'
            });
            await page.keyboard.press('Enter');
        }
    }
}

async function rotateCaptcha(page, captchaInfo, angle) {
    if (!captchaInfo.element) return;

    const boundingBox = await captchaInfo.element.boundingBox();
    if (!boundingBox) return;

    const centerX = boundingBox.x + boundingBox.width / 2;
    const centerY = boundingBox.y + boundingBox.height / 2;

    await page.mouse.move(centerX, centerY);
    await humanMouseMove(page, centerX + 10, centerY + 10);
    await page.mouse.down();
    await humanMouseMove(page, centerX + angle, centerY);
    await page.mouse.up();
}

async function humanMouseMove(page, targetX, targetY) {
    const currentPos = await page.evaluate(() => ({
        x: window._lastMouseX ?? 0,
        y: window._lastMouseY ?? 0
    }));

    const steps = 20;
    for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const eased = t * t * (3 - 2 * t);
        const x = currentPos.x + (targetX - currentPos.x) * eased;
        const y = currentPos.y + (targetY - currentPos.y) * eased;
        await page.mouse.move(x, y);
        await randomDelay(5, 15);
    }
}

async function randomDelay(min, max) {
    const delay = Math.floor(Math.random() * (max - min + 1) + min);
    return new Promise((resolve) => setTimeout(resolve, delay));
}

async function executeTask(page, context) {
    const normalizedTask = (context.task ?? '').toLowerCase();

    emitEvent('progress', { message: `Executing task: ${context.task}` });

    if (normalizedTask.includes('search')) {
        await performSearch(page, context.query, context.task);
    } else if (normalizedTask.includes('fill')) {
        await fillForm(page, context.formData);
    } else if (normalizedTask.includes('click')) {
        await clickElement(page, context.target ?? context.task);
    } else {
        emitEvent('progress', { message: 'No specific task handler matched. Capturing page context.' });
    }

    stats.actionsPerformed += 1;
}

async function performSearch(page, searchQuery, fallbackTask) {
    const queryText = searchQuery ?? extractSearchQuery(fallbackTask ?? '');
    if (!queryText) {
        logWarn('No search query provided.');
        return;
    }

    emitEvent('progress', { message: `Searching for "${queryText}"` });

    const searchInput = await page.$('input[type="search"], input[name="q"], input[name="search"]');
    if (!searchInput) {
        logWarn('Search input not found on page.');
        return;
    }

    await searchInput.click({ clickCount: 3 });
    await searchInput.type(queryText, { delay: 100 });
    await page.keyboard.press('Enter');
    await page.waitForNavigation({ waitUntil: 'networkidle2' });
}

async function fillForm(page, data) {
    emitEvent('progress', { message: 'Scanning for form fields' });

    const fields = await page.$$(
        'input[type="text"], input[type="email"], input[type="tel"], input[type="url"], textarea'
    );

    const providedData = (data && typeof data === 'object') ? data : {};

    for (const field of fields) {
        const name = await field.evaluate((el) => el.name || el.id || '');
        const value = resolveFormValue(name, providedData);
        if (!value) continue;

        await field.click({ clickCount: 3 });
        await field.type(value, { delay: 60 });
        await randomDelay(150, 350);
    }

    emitEvent('progress', { message: 'Form fields populated' });
}

async function clickElement(page, descriptor) {
    const selector = extractSelector(descriptor);
    emitEvent('progress', { message: `Attempting to click "${selector}"` });

    const element = await page.$(selector);
    if (!element) {
        logWarn(`Unable to find element for selector: ${selector}`);
        return;
    }

    await element.scrollIntoViewIfNeeded();
    await randomDelay(150, 300);
    await element.click();
}

function extractSearchQuery(taskText) {
    const match = taskText.match(/search(?: for)? (.+)/i);
    return match ? match[1] : null;
}

function extractSelector(taskText) {
    if (!taskText) {
        return 'button';
    }

    if (taskText.startsWith('.') || taskText.startsWith('#') || taskText.startsWith('//')) {
        return taskText;
    }

    const normalized = taskText.toLowerCase();
    if (normalized.includes('button')) return 'button';
    if (normalized.includes('link')) return 'a';

    return `[aria-label*="${taskText}"], button:contains("${taskText}")`;
}

function resolveFormValue(name, data) {
    const lower = (name ?? '').toLowerCase();
    if (lower.includes('email')) return data.email ?? 'john.doe@example.com';
    if (lower.includes('name')) return data.name ?? 'John Doe';
    if (lower.includes('phone')) return data.phone ?? '555-0100';
    if (lower.includes('company')) return data.company ?? 'Acme Corp';
    if (lower.includes('message') || lower.includes('comment')) {
        return data.message ?? 'Automated submission from the voice browser agent.';
    }
    return data[name] ?? null;
}

const crawler = new PuppeteerCrawler({
    maxRequestsPerCrawl: Math.max(1, maxDepth),
    maxConcurrency: 1,
    async requestHandler({ page, request }) {
        stats.pagesVisited += 1;
        emitEvent('progress', { message: `Processing ${request.url}` });

        await page.waitForTimeout(1500);

        const screenshot = await page.screenshot({ encoding: 'base64', fullPage: true });

        const captchaInfo = await detectCaptcha(page);
        if (captchaInfo.detected) {
            const result = await solveCaptchaWithWorldModel(page, captchaInfo);
            if (!result.success) {
                logWarn('Skipping page due to unsolved CAPTCHA.');
                return;
            }
        }

        await executeTask(page, { task, query, target, formData, rawCommand, intent });

        const scraped = await scrapePageData(page, request.url, screenshot);
        if (scraped) {
            stats.dataExtracted += 1;
            await Dataset.pushData(scraped);

            if (stackAIWebhook) {
                await axios.post(stackAIWebhook, {
                    event: 'data_extracted',
                    url: request.url,
                    data: scraped
                }).catch((error) => {
                    logWarn(`Stack AI webhook failed: ${error.message}`);
                });
            }
        }
    }
});

async function scrapePageData(page, url, screenshot) {
    const title = await page.title();
    const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 5000));

    const data = {
        url,
        title,
        task,
        query,
        target,
        timestamp: new Date().toISOString(),
        screenshot,
        rawCommand,
        intent,
        metadata,
        narration: `Captured content from ${title || url}`,
        excerpt: bodyText
    };

    emitEvent('progress', { message: `Captured data from ${url}` });
    return data;
}

try {
    await crawler.run([startUrl]);
    stats.completedAt = new Date().toISOString();

    if (stackAIWebhook) {
        await axios.post(stackAIWebhook, {
            event: 'task_complete',
            stats
        }).catch((error) => {
            logWarn(`Final webhook failed: ${error.message}`);
        });
    }

    emitEvent('status', { message: 'Apify actor run completed', animation: 'success' });
    logInfo(`Final statistics: ${JSON.stringify(stats, null, 2)}`);
} catch (error) {
    emitEvent('status', { message: `Actor run failed: ${error.message}`, animation: 'error' });
    logError(`Actor run failed: ${error.stack}`);
    throw error;
} finally {
    await Actor.exit();
}
