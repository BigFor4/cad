FROM python:3.12-slim-bookworm

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    CAD_HOST=0.0.0.0 \
    CAD_PORT=8099

# The original text layout code reads Liberation TrueType metrics on Linux.
RUN apt-get update \
    && apt-get install -y --no-install-recommends fonts-liberation2 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 10001 --create-home cad

WORKDIR /app
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY cad_native ./cad_native
COPY contracts ./contracts

USER cad
EXPOSE 8099
STOPSIGNAL SIGINT
# Includes the HTTP API, MongoDB queue consumer, and cad_native convert subprocess.
CMD ["python", "-m", "cad_native.server"]
