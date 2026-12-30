require("dotenv").config();

const { OpenAI } = require("openai");

const {
    setDefaultOpenAIClient,
    setOpenAIAPI,
    setTracingDisabled
} = require("@openai/agents");


const testing = process.env.npm_lifecycle_event === "test";


function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}


async function geminiRequest(url, options) {
    if (testing) {
        await wait(5000);
    }

    let response = await fetch(url, options);

    if (response.status === 429 && testing) {
        console.log("Rate limit reached. Retrying in 65 seconds...");

        await response.body?.cancel();
        await wait(65000);

        response = await fetch(url, options);
    }

    return response;
}


const client = new OpenAI({
    apiKey: process.env.GEMINI_API_KEY,
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    fetch: geminiRequest,
    maxRetries: testing ? 0 : 2
});


setDefaultOpenAIClient(client);
setOpenAIAPI("chat_completions");
setTracingDisabled(true);


const model = "gemini-3.1-flash-lite";


module.exports = model;