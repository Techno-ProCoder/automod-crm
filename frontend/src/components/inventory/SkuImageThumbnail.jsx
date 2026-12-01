import { useEffect, useState } from "react";
import axios from "axios";
import { FiImage } from "react-icons/fi";
import { getApiUrl } from "../../utils/apiPrefix";

/**
 * Auth-protected SKU image thumbnail / preview.
 */
export default function SkuImageThumbnail({
  skuId,
  imageFileName,
  size = 32,
  alt = "SKU",
  style = {},
  className = "",
  showPlaceholder = true,
  objectFit = "cover",
}) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!skuId || !imageFileName) {
      setBlobUrl(null);
      setFailed(false);
      return undefined;
    }

    let cancelled = false;
    let objectUrl = null;
    const token = localStorage.getItem("accessToken");

    axios
      .get(getApiUrl(`skus/${skuId}/image`), {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob",
      })
      .then((res) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(res.data);
        setBlobUrl(objectUrl);
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) {
          setBlobUrl(null);
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [skuId, imageFileName]);

  const dimension = typeof size === "number" ? `${size}px` : size;

  if (!imageFileName || failed) {
    if (!showPlaceholder) return null;
    return (
      <div
        className={className}
        style={{
          width: dimension,
          height: dimension,
          borderRadius: "6px",
          background: "#F3F4F6",
          border: "1px solid #E5E7EB",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#9CA3AF",
          flexShrink: 0,
          ...style,
        }}
        aria-hidden="true"
      >
        <FiImage size={Math.max(12, Math.round(Number(size) * 0.45) || 14)} />
      </div>
    );
  }

  if (!blobUrl) {
    return (
      <div
        className={className}
        style={{
          width: dimension,
          height: dimension,
          borderRadius: "6px",
          background: "#F9FAFB",
          border: "1px solid #E5E7EB",
          flexShrink: 0,
          ...style,
        }}
      />
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      className={className}
      style={{
        width: dimension,
        height: dimension,
        borderRadius: "6px",
        objectFit,
        border: "1px solid #E5E7EB",
        background: "#fff",
        flexShrink: 0,
        ...style,
      }}
    />
  );
}

export function SkuImagePreview({ skuId, imageFileName, localPreviewUrl, maxHeight = 180, alt = "SKU image" }) {
  const previewSrc = localPreviewUrl || null;

  if (previewSrc) {
    return (
      <img
        src={previewSrc}
        alt={alt}
        style={{
          maxWidth: "100%",
          maxHeight,
          borderRadius: "8px",
          objectFit: "contain",
          border: "1px solid #E5E7EB",
          background: "#fff",
        }}
      />
    );
  }

  if (!skuId || !imageFileName) return null;

  return (
    <SkuImageThumbnail
      skuId={skuId}
      imageFileName={imageFileName}
      size="auto"
      alt={alt}
      objectFit="contain"
      showPlaceholder={false}
      style={{
        width: "100%",
        maxHeight,
        height: "auto",
        minHeight: 80,
      }}
    />
  );
}
