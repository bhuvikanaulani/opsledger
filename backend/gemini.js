require("dotenv").config();

const { OpenAI } = require("openai");

const {
    setDefaultOpenAIClient,
    setOpenAIAPI,
    setTracingDisabled
} = require("@openai/agents");


const client = new OpenAI({
    apiKey: process.env.GEMINI_API_KEY,
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/"
});

setDefaultOpenAIClient(client);
setOpenAIAPI("chat_completions");
setTracingDisabled(true);

const model = "gemini-3.1-flash-lite";

module.exports = model;