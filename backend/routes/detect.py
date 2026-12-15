"""AI inference endpoint connecting mobile camera frames to sidewalk_ai YOLO."""

from __future__ import annotations

import base64
import binascii

from flask import Blueprint, jsonify, request

detect_bp = Blueprint("detect", __name__, url_prefix="/api")


def _load_inference_service():
    """Import the optional vision stack only when a detection endpoint is used."""
    try:
        from services.ai_inference_service import (
            ModelLoadError,
            ai_inference_service,
            decode_base64_image,
        )
    except ModuleNotFoundError as exc:
        class ModelLoadError(RuntimeError):
            pass

        raise ModelLoadError(
            "AI inference dependencies are unavailable. Install sidewalk_ai/requirements.txt."
        ) from exc
    return ModelLoadError, ai_inference_service, decode_base64_image


@detect_bp.route("/detect/status", methods=["GET"])
def detection_engine_status():
    """Report YOLO model load status (attempts lazy load when ?load=true)."""
    try:
        ModelLoadError, ai_inference_service, _ = _load_inference_service()
    except RuntimeError as exc:
        return jsonify({"loaded": False, "error": str(exc)}), 503
    if request.args.get("load", "").lower() == "true":
        try:
            ai_inference_service.ensure_loaded()
        except ModelLoadError as exc:
            return jsonify({"loaded": False, "error": str(exc)}), 503
    return jsonify(ai_inference_service.get_status()), 200


@detect_bp.route("/detect", methods=["POST"])
def detect_obstacles():
    """Run YOLO sidewalk hazard detection on an uploaded camera frame."""
    conf_raw = request.args.get("conf")
    conf_threshold = None
    if conf_raw is not None:
        try:
            conf_threshold = float(conf_raw)
        except ValueError:
            return jsonify({"error": "'conf' query parameter must be numeric."}), 400

    try:
        if "image" in request.files:
            image_bytes = request.files["image"].read()
        elif request.is_json:
            payload = request.get_json(silent=True) or {}
            b64 = payload.get("image_base64")
            if not isinstance(b64, str) or not b64.strip():
                return jsonify({"error": "'image_base64' field is required in JSON."}), 400
            cleaned = b64.split(",", 1)[1] if b64.startswith("data:") and "," in b64 else b64
            image_bytes = base64.b64decode(cleaned, validate=True)
            if not (image_bytes.startswith(b"\xff\xd8\xff") or image_bytes.startswith(b"\x89PNG\r\n\x1a\n") or image_bytes.startswith(b"RIFF") and image_bytes[8:12] == b"WEBP"):
                return jsonify({"error": "Unable to decode image bytes as JPEG/PNG/WebP."}), 400
            if conf_threshold is None and "conf" in payload:
                conf_threshold = float(payload["conf"])
        else:
            return (
                jsonify(
                    {
                        "error": "Provide multipart file 'image' or JSON body with 'image_base64'."
                    }
                ),
                400,
            )

    except (ValueError, binascii.Error) as exc:
        return jsonify({"error": str(exc)}), 400

    try:
        ModelLoadError, ai_inference_service, _ = _load_inference_service()
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 503

    try:
        detections, width, height = ai_inference_service.analyze_image_bytes(
            image_bytes=image_bytes,
            conf_threshold=conf_threshold,
        )
        return (
            jsonify(
                {
                    "count": len(detections),
                    "frame_width": width,
                    "frame_height": height,
                    "detections": detections,
                }
            ),
            200,
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except ModelLoadError as exc:
        return jsonify({"error": str(exc)}), 503
