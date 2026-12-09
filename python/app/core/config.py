from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "PeopleCore Processing Engine"
    APP_ENV: str = "development"
    PORT: int = 8000
    INTERNAL_SERVICE_TOKEN: str = "change-me-internal-service-token-dev"
    BACKEND_INTERNAL_URL: str = "http://localhost:4000"
    DEFAULT_TIMEZONE: str = "Asia/Kolkata"
    DEFAULT_CURRENCY: str = "INR"
    AI_ENABLED: bool = True
    AI_PROVIDER: str = "mock"
    AI_BASE_URL: str = ""
    AI_API_KEY: str = ""
    AI_MODEL: str = "mock-hr-v1"
    AI_EMBEDDING_PROVIDER: str = "mock"
    AI_EMBEDDING_MODEL: str = "mock-embed-384"
    AI_TIMEOUT_SECONDS: int = 15
    AI_MAX_OUTPUT_TOKENS: int = 1000
    AI_MAX_CONCURRENCY: int = 2
    LOG_LEVEL: str = "info"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
