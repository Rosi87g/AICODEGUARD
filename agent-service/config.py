import os
# pyrefly: ignore[missing-import]
from dotenv import load_dotenv

load_dotenv()

AGENT_SERVICE_PORT = int(
    os.getenv("AGENT_SERVICE_PORT", "9000")
)

CODEGUARD_BACKEND_URL = os.getenv(
    "CODEGUARD_BACKEND_URL",
    "http://localhost:8081"
)