"""Mongo client + database handle, importable from anywhere."""
import logging
from motor.motor_asyncio import AsyncIOMotorClient

from app.config import MONGO_URL, DB_NAME

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s :: %(message)s")
logger = logging.getLogger("chand")

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]


async def close_db():
    client.close()
