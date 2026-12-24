FROM python:3.13-slim

WORKDIR /app

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY dataset ./dataset
COPY backend/app ./app
COPY backend/evals ./evals

ENV DATABASE_PATH=/app/data/twiggy_genie.db \
    DATASET_DIR=/app/dataset/twiggy_genie_v1 \
    PORT=8000

RUN mkdir -p /app/data

EXPOSE 8000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
