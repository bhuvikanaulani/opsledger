from fastapi import FastAPI

app = FastAPI(title="OpsLedger")


@app.get("/health")
def health():
    return {"status": "ok"}