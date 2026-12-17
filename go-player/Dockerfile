# Build environment for the Looking Glass Go's lkg-player (OpenGlass firmware).
# Debian 13 "trixie" for ARM64, the same system as the Go's firmware, with the
# development packages named on the PACKAGES line of lkg-player/Makefile.
FROM --platform=linux/arm64 debian:trixie

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      build-essential pkg-config file \
      libgbm-dev libegl-dev libgles-dev libdrm-dev \
      libpng-dev libjpeg62-turbo-dev libheif-dev \
      libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev \
      libswscale-dev \
 && rm -rf /var/lib/apt/lists/*
