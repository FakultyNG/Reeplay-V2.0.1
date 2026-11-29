#!/usr/bin/env python3
"""Fail when an iOS simulator screenshot is effectively a blank black frame."""

import math
import struct
import sys
import zlib


def paeth(left: int, above: int, upper_left: int) -> int:
    prediction = left + above - upper_left
    left_distance = abs(prediction - left)
    above_distance = abs(prediction - above)
    upper_left_distance = abs(prediction - upper_left)
    if left_distance <= above_distance and left_distance <= upper_left_distance:
        return left
    if above_distance <= upper_left_distance:
        return above
    return upper_left


def read_png(path: str):
    with open(path, "rb") as screenshot:
        data = screenshot.read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("screenshot is not a PNG")

    offset = 8
    image_data = bytearray()
    width = height = bit_depth = color_type = interlace = None
    while offset < len(data):
        length = struct.unpack(">I", data[offset : offset + 4])[0]
        chunk_type = data[offset + 4 : offset + 8]
        chunk = data[offset + 8 : offset + 8 + length]
        offset += length + 12
        if chunk_type == b"IHDR":
            width, height, bit_depth, color_type, _, _, interlace = struct.unpack(
                ">IIBBBBB", chunk
            )
        elif chunk_type == b"IDAT":
            image_data.extend(chunk)
        elif chunk_type == b"IEND":
            break

    if bit_depth != 8 or color_type not in (2, 6) or interlace != 0:
        raise ValueError(
            f"unsupported PNG format: depth={bit_depth}, color={color_type}, interlace={interlace}"
        )

    channels = 3 if color_type == 2 else 4
    stride = width * channels
    decompressed = zlib.decompress(image_data)
    previous = bytearray(stride)
    rows = []
    cursor = 0

    for _ in range(height):
        filter_type = decompressed[cursor]
        cursor += 1
        row = bytearray(decompressed[cursor : cursor + stride])
        cursor += stride
        for index in range(stride):
            left = row[index - channels] if index >= channels else 0
            above = previous[index]
            upper_left = previous[index - channels] if index >= channels else 0
            if filter_type == 1:
                row[index] = (row[index] + left) & 0xFF
            elif filter_type == 2:
                row[index] = (row[index] + above) & 0xFF
            elif filter_type == 3:
                row[index] = (row[index] + ((left + above) // 2)) & 0xFF
            elif filter_type == 4:
                row[index] = (row[index] + paeth(left, above, upper_left)) & 0xFF
            elif filter_type != 0:
                raise ValueError(f"unsupported PNG filter: {filter_type}")
        rows.append(row)
        previous = row

    return width, height, channels, rows


def assert_visible(path: str) -> None:
    width, height, channels, rows = read_png(path)
    step = max(1, min(width, height) // 250)
    luminance = []
    visible = 0

    for y in range(0, height, step):
        row = rows[y]
        for x in range(0, width, step):
            offset = x * channels
            red, green, blue = row[offset : offset + 3]
            value = 0.2126 * red + 0.7152 * green + 0.0722 * blue
            luminance.append(value)
            if max(red, green, blue) >= 24:
                visible += 1

    visible_ratio = visible / len(luminance)
    average = sum(luminance) / len(luminance)
    deviation = math.sqrt(
        sum((value - average) ** 2 for value in luminance) / len(luminance)
    )
    print(
        f"Screenshot visibility: non-dark={visible_ratio:.2%}, luminance_stddev={deviation:.2f}"
    )
    if visible_ratio < 0.01 or deviation < 3.0:
        raise SystemExit("The first rendered frame is effectively blank")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: assert-screenshot-visible.py SCREENSHOT.png")
    assert_visible(sys.argv[1])
