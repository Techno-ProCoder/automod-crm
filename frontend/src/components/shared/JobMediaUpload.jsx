import React, { useState, useRef, useEffect } from 'react';
import { FiUpload, FiImage, FiVideo, FiX, FiDownload, FiEye, FiLoader, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import axios from 'axios';
import CrmSkeleton from './CrmSkeleton';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const theme = {
  primary: "#FF7A00",
  secondary: "#2E2E2E",
  background: "#FFFFFF",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  error: "#FF5757",
  success: "#10B981",
  warning: "#F59E0B",
};

const STEP_TYPES = [
  { value: 'entry', label: 'Entry Inspection', description: 'Optional photos when vehicle enters (parking)' },
  { value: 'exit', label: 'Exit Inspection', description: 'Optional photos when vehicle leaves (return to parking)' },
  { value: 'receiving', label: 'Receiving (Pre-Check)', description: 'Images when car is received' },
  { value: 'pre_inspection', label: 'Pre-Inspection', description: 'Condition before work starts' },
  { value: 'ready_for_pickup', label: 'Ready for Pickup', description: 'After job completion images' },
  { value: 'after_job', label: 'After Job', description: 'Final condition photos/videos' },
  { value: 'general', label: 'General', description: 'Other job-related media' },
];

/**
 * Fetches a media file via axios (Authorization header) and renders as blob URL.
 * This avoids Cross-Origin-Resource-Policy issues entirely.
 */
const BlobMedia = ({ src, type, alt, style }) => {
  const [blobUrl, setBlobUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    setBlobUrl(null);

    const token = localStorage.getItem('accessToken');
    // Strip any existing ?token= from the src and use Authorization header instead
    const cleanUrl = src.replace(/[?&]token=[^&]*/g, '').replace(/\?$/, '');
    axios.get(cleanUrl, {
      headers: { Authorization: `Bearer ${token}` },
      responseType: 'blob',
    }).then(res => {
      if (!cancelled) {
        const url = URL.createObjectURL(res.data);
        setBlobUrl(url);
        setLoading(false);
      }
    }).catch(() => {
      if (!cancelled) { setFailed(true); setLoading(false); }
    });

    return () => { cancelled = true; };
  }, [src]);

  useEffect(() => {
    return () => { if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, [blobUrl]);

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', minHeight: '200px', color: '#6B7280' }}>
        <FiLoader size={24} style={{ animation: 'spin 1s linear infinite' }} />
      </div>
    );
  }

  if (failed || !blobUrl) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', minHeight: '200px', color: '#6B7280', fontSize: '13px' }}>
        Failed to load media
      </div>
    );
  }

  if (type === 'video') {
    return <video src={blobUrl} controls autoPlay style={style} />;
  }
  return <img src={blobUrl} alt={alt || ''} style={style} />;
};

/**
 * Fetches an image thumbnail via axios and displays as blob.
 */
const BlobThumbnail = ({ src, alt, style, onError }) => {
  const [blobUrl, setBlobUrl] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const token = localStorage.getItem('accessToken');
    const cleanUrl = src.replace(/[?&]token=[^&]*/g, '').replace(/\?$/, '');
    axios.get(cleanUrl, {
      headers: { Authorization: `Bearer ${token}` },
      responseType: 'blob',
    }).then(res => {
      if (mountedRef.current) setBlobUrl(URL.createObjectURL(res.data));
    }).catch(() => {
      if (mountedRef.current && onError) onError();
    });

    return () => { mountedRef.current = false; };
  }, [src]);

  useEffect(() => {
    return () => { if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, [blobUrl]);

  if (!blobUrl) {
    return <div style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#E2E8F0' }}><FiLoader size={16} color="#94A3B8" style={{ animation: 'spin 1s linear infinite' }} /></div>;
  }
  return <img src={blobUrl} alt={alt || ''} style={style} />;
};

const JobMediaUpload = ({
  jobId,
  stepType = null,
  tier = 'tier4',
  onUploadComplete = null,
  showExisting = true,
  compact = false,
  iconModal = false,
  allowedStepTypes = null,
  /** When true, hide upload/download actions — view existing media only. */
  readOnly = false,
  /** Changes when parent job details poll detects new uploads — triggers a silent media refresh. */
  refreshTrigger = undefined,
}) => {
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [existingMedia, setExistingMedia] = useState([]);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [selectedStepType, setSelectedStepType] = useState(
    stepType || (allowedStepTypes?.[0] ?? 'receiving')
  );
  const [description, setDescription] = useState('');
  const [previewMedia, setPreviewMedia] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [iconModalOpen, setIconModalOpen] = useState(false);

  const fileInputRef = useRef(null);
  const prevRefreshTriggerRef = useRef(undefined);

  const availableStepTypes = allowedStepTypes
    ? STEP_TYPES.filter(st => allowedStepTypes.includes(st.value))
    : STEP_TYPES;

  const fetchExistingMedia = async (silent = false) => {
    if (!jobId) return;
    try {
      if (!silent) setLoadingMedia(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/${tier}/jobs/${jobId}/media`, {
        headers: { Authorization: `Bearer ${token}` },
        params: stepType ? { step_type: stepType } : {}
      });
      setExistingMedia(response.data?.data || []);
    } catch (err) {
      console.error('Error fetching media:', err);
    } finally {
      if (!silent) setLoadingMedia(false);
    }
  };

  useEffect(() => {
    if (!jobId || !showExisting) return;
    if (iconModal && !iconModalOpen) return;
    fetchExistingMedia();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, showExisting, selectedStepType, iconModal, iconModalOpen]);

  useEffect(() => {
    if (!jobId || !showExisting || refreshTrigger === undefined) return;
    if (prevRefreshTriggerRef.current === undefined) {
      prevRefreshTriggerRef.current = refreshTrigger;
      return;
    }
    if (prevRefreshTriggerRef.current === refreshTrigger) return;
    prevRefreshTriggerRef.current = refreshTrigger;
    fetchExistingMedia(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTrigger, jobId, showExisting]);

  const handleFileSelect = (e) => {
    const selectedFiles = Array.from(e.target.files);
    const validFiles = selectedFiles.filter(file => {
      const isValid = file.type.startsWith('image/') || file.type.startsWith('video/');
      const isUnderLimit = file.size <= 100 * 1024 * 1024;
      return isValid && isUnderLimit;
    });
    if (validFiles.length !== selectedFiles.length) {
      setError('Some files were skipped (invalid type or over 100MB)');
      setTimeout(() => setError(''), 3000);
    }
    const filesWithPreview = validFiles.map(file => ({
      file,
      preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      type: file.type.startsWith('image/') ? 'image' : 'video'
    }));
    setFiles(prev => [...prev, ...filesWithPreview]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeFile = (index) => {
    setFiles(prev => {
      const newFiles = [...prev];
      if (newFiles[index].preview) URL.revokeObjectURL(newFiles[index].preview);
      newFiles.splice(index, 1);
      return newFiles;
    });
  };

  const handleUpload = async () => {
    if (files.length === 0 || !jobId) return;
    try {
      setUploading(true);
      setUploadProgress(0);
      setError('');
      setSuccess('');
      const formData = new FormData();
      files.forEach(({ file }) => formData.append('files', file));
      formData.append('step_type', selectedStepType);
      if (description) formData.append('description', description);

      const token = localStorage.getItem('accessToken');
      const response = await axios.post(
        `${API_URL}/${tier}/jobs/${jobId}/media/upload`,
        formData,
        {
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (progressEvent) => {
            setUploadProgress(Math.round((progressEvent.loaded * 100) / progressEvent.total));
          }
        }
      );

      if (response.data?.success) {
        setSuccess(`${response.data.data.uploaded.length} file(s) uploaded successfully!`);
        files.forEach(({ preview }) => { if (preview) URL.revokeObjectURL(preview); });
        setFiles([]);
        setDescription('');
        if (showExisting) await fetchExistingMedia();
        if (onUploadComplete) onUploadComplete(response.data.data.uploaded);
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch (err) {
      console.error('Upload error:', err);
      setError(err.response?.data?.message || 'Failed to upload files');
      setTimeout(() => setError(''), 5000);
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const getMediaUrl = (media) => {
    const token = localStorage.getItem('accessToken');
    return `${API_URL}/${tier}/jobs/${jobId}/media/${media.id}?token=${token}`;
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  const formatDate = (dateStr) => {
    return new Date(dateStr).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  };

  const handleDownloadZip = async () => {
    if (!jobId) return;
    try {
      setDownloadingZip(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/${tier}/jobs/${jobId}/media/download-zip`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      const disposition = response.headers['content-disposition'];
      const match = disposition?.match(/filename="?(.+?)"?$/);
      link.download = match?.[1] || `job_${jobId}_media.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error downloading zip:', err);
      setError(err.response?.status === 404 ? 'No media files to download' : 'Download failed');
      setTimeout(() => setError(''), 3000);
    } finally {
      setDownloadingZip(false);
    }
  };

  const openPreview = (media) => setPreviewMedia(media);
  const closePreview = () => setPreviewMedia(null);

  const navigatePreview = (dir) => {
    if (!previewMedia) return;
    const idx = existingMedia.findIndex(m => m.id === previewMedia.id);
    const nextIdx = idx + dir;
    if (nextIdx >= 0 && nextIdx < existingMedia.length) {
      setPreviewMedia(existingMedia[nextIdx]);
    }
  };

  const previewIdx = previewMedia ? existingMedia.findIndex(m => m.id === previewMedia.id) : -1;

  const renderFullPanel = (embeddedInModal = false) => (
    <div
      style={
        embeddedInModal
          ? { background: theme.background }
          : {
              background: theme.background,
              border: `1px solid ${theme.border}`,
              borderRadius: '8px',
              padding: '16px',
            }
      }
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '16px',
          paddingBottom: embeddedInModal ? 0 : '12px',
          borderBottom: embeddedInModal ? 'none' : `1px solid ${theme.border}`,
        }}
      >
        {!embeddedInModal && (
          <h3
            style={{
              margin: 0,
              fontSize: '14px',
              fontWeight: 700,
              color: theme.textPrimary,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <FiImage size={16} color={theme.primary} />
            Job Photos & Videos
          </h3>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: embeddedInModal ? 0 : 'auto' }}>
          {existingMedia.length > 0 && (
            <span
              style={{
                background: '#f0f9ff',
                color: '#0369a1',
                padding: '4px 8px',
                borderRadius: '12px',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              {existingMedia.length} file(s)
            </span>
          )}
          {existingMedia.length > 0 && !readOnly && (
            <button
              onClick={handleDownloadZip}
              disabled={downloadingZip}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '5px 10px',
                background: '#EFF6FF',
                color: '#2563EB',
                border: '1px solid #BFDBFE',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: 600,
                cursor: downloadingZip ? 'not-allowed' : 'pointer',
                opacity: downloadingZip ? 0.6 : 1,
              }}
              title="Download all media as ZIP"
            >
              <FiDownload size={12} />
              {downloadingZip ? 'Downloading...' : 'Download ZIP'}
            </button>
          )}
        </div>
      </div>

      {/* Step Type Selector */}
      {!stepType && (
        <div style={{ marginBottom: '16px' }}>
          <label
            style={{
              display: 'block',
              fontSize: '12px',
              fontWeight: 600,
              color: theme.textSecondary,
              marginBottom: '6px',
            }}
          >
            Step Type
          </label>
          <select
            value={selectedStepType}
            onChange={(e) => setSelectedStepType(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 12px',
              border: `1px solid ${theme.border}`,
              borderRadius: '6px',
              fontSize: '12px',
              background: 'white',
              cursor: 'pointer',
            }}
          >
            {availableStepTypes.map((st) => (
              <option key={st.value} value={st.value}>
                {st.label} - {st.description}
              </option>
            ))}
          </select>
        </div>
      )}

      {!readOnly && (
      <>
      {/* Upload Area */}
      <div
        onClick={() => !uploading && fileInputRef.current?.click()}
        style={{
          border: `2px dashed ${theme.border}`,
          borderRadius: '8px',
          padding: '24px',
          textAlign: 'center',
          cursor: uploading ? 'not-allowed' : 'pointer',
          transition: 'all 0.2s',
          background: '#fafafa',
        }}
        onMouseEnter={(e) => {
          if (!uploading) {
            e.currentTarget.style.borderColor = theme.primary;
            e.currentTarget.style.background = '#fff7ed';
          }
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = theme.border;
          e.currentTarget.style.background = '#fafafa';
        }}
      >
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileSelect}
          accept="image/*,video/*"
          multiple
          style={{ display: 'none' }}
        />
        <FiUpload size={32} color={theme.primary} style={{ marginBottom: '8px' }} />
        <p style={{ margin: '0 0 4px 0', fontSize: '13px', color: theme.textPrimary, fontWeight: 600 }}>
          Click or drag files to upload
        </p>
        <p style={{ margin: 0, fontSize: '11px', color: theme.textSecondary }}>
          Images (JPEG, PNG, WebP) & Videos (MP4, WebM) up to 100MB each
        </p>
      </div>

      {/* Selected Files Preview */}
      {files.length > 0 && (
        <div style={{ marginTop: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: theme.textSecondary }}>
              Selected Files ({files.length})
            </span>
            <button
              onClick={() => setFiles([])}
              style={{ background: 'none', border: 'none', color: theme.error, fontSize: '11px', cursor: 'pointer' }}
            >
              Clear All
            </button>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))',
              gap: '8px',
            }}
          >
            {files.map((item, index) => (
              <div
                key={index}
                style={{
                  position: 'relative',
                  aspectRatio: '1',
                  borderRadius: '6px',
                  overflow: 'hidden',
                  background: '#f1f5f9',
                }}
              >
                {item.type === 'image' && item.preview ? (
                  <img src={item.preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexDirection: 'column',
                      gap: '4px',
                    }}
                  >
                    <FiVideo size={20} color={theme.textSecondary} />
                    <span style={{ fontSize: '9px', color: theme.textSecondary }}>Video</span>
                  </div>
                )}
                <button
                  onClick={() => removeFile(index)}
                  style={{
                    position: 'absolute',
                    top: '4px',
                    right: '4px',
                    width: '20px',
                    height: '20px',
                    borderRadius: '50%',
                    background: 'rgba(0,0,0,0.6)',
                    border: 'none',
                    color: 'white',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <FiX size={12} />
                </button>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '12px' }}>
            <input
              type="text"
              placeholder="Add description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                border: `1px solid ${theme.border}`,
                borderRadius: '6px',
                fontSize: '12px',
                boxSizing: 'border-box',
              }}
            />
          </div>
          <button
            onClick={handleUpload}
            disabled={uploading}
            style={{
              width: '100%',
              marginTop: '12px',
              padding: '10px',
              background: uploading ? '#94a3b8' : theme.success,
              color: 'white',
              border: 'none',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: uploading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
          >
            {uploading ? (
              <>
                <FiLoader size={14} style={{ animation: 'spin 1s linear infinite' }} /> Uploading... {uploadProgress}%
              </>
            ) : (
              <>
                <FiUpload size={14} /> Upload {files.length} File(s)
              </>
            )}
          </button>
        </div>
      )}
      </>
      )}

      {/* Messages */}
      {!readOnly && error && (
        <div
          style={{
            marginTop: '12px',
            padding: '10px',
            background: '#FEE2E2',
            borderRadius: '6px',
            color: theme.error,
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <FiX size={14} />
          {error}
        </div>
      )}
      {!readOnly && success && (
        <div
          style={{
            marginTop: '12px',
            padding: '10px',
            background: '#D1FAE5',
            borderRadius: '6px',
            color: theme.success,
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          ✓ {success}
        </div>
      )}

      {/* Existing Media Grid */}
      {showExisting && (
        <div style={{ marginTop: '20px' }}>
          <h4
            style={{
              margin: '0 0 12px 0',
              fontSize: '13px',
              fontWeight: 600,
              color: theme.textPrimary,
              paddingBottom: '8px',
              borderBottom: `1px solid ${theme.border}`,
            }}
          >
            Uploaded Media
          </h4>
          {loadingMedia ? (
            <CrmSkeleton name="job-media-upload-grid" loading layout="job-media-upload-grid">
              <div style={{ minHeight: 120, width: '100%' }} />
            </CrmSkeleton>
          ) : existingMedia.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '20px', color: theme.textSecondary }}>
              <FiImage size={24} />
              <p style={{ margin: '8px 0 0 0', fontSize: '12px' }}>No media uploaded yet</p>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                gap: '12px',
              }}
            >
              {existingMedia.map((media) => (
                <div
                  key={media.id}
                  style={{
                    borderRadius: '8px',
                    overflow: 'hidden',
                    border: `1px solid ${theme.border}`,
                    background: '#f8fafc',
                  }}
                >
                  <div
                    style={{
                      aspectRatio: '4/3',
                      position: 'relative',
                      background: '#e2e8f0',
                      cursor: 'pointer',
                    }}
                    onClick={() => openPreview(media)}
                  >
                    {media.media_type === 'image' ? (
                      <BlobThumbnail
                        src={`${API_URL}/${tier}/jobs/${jobId}/media/${media.id}?thumbnail=true`}
                        alt={media.original_file_name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexDirection: 'column',
                          gap: '4px',
                        }}
                      >
                        <FiVideo size={24} color={theme.textSecondary} />
                        <span style={{ fontSize: '10px', color: theme.textSecondary }}>Video</span>
                      </div>
                    )}
                    <div
                      style={{
                        position: 'absolute',
                        top: '4px',
                        left: '4px',
                        background: 'rgba(0,0,0,0.7)',
                        color: 'white',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        fontSize: '9px',
                        fontWeight: 600,
                        textTransform: 'capitalize',
                      }}
                    >
                      {media.step_type?.replace('_', ' ')}
                    </div>
                  </div>
                  <div style={{ padding: '8px' }}>
                    <div
                      style={{
                        fontSize: '11px',
                        color: theme.textPrimary,
                        fontWeight: 500,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        marginBottom: '4px',
                      }}
                      title={media.original_file_name}
                    >
                      {media.original_file_name}
                    </div>
                    <div style={{ fontSize: '10px', color: theme.textSecondary, marginBottom: '4px' }}>
                      {formatFileSize(media.file_size)} • {formatDate(media.created_at)}
                    </div>
                    {media.uploaded_by_name && (
                      <div style={{ fontSize: '10px', color: theme.textSecondary }}>
                        By: {media.uploaded_by_name}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '4px', marginTop: '8px' }}>
                      <button
                        onClick={() => openPreview(media)}
                        style={{
                          flex: 1,
                          padding: '4px',
                          background: '#f0f9ff',
                          border: 'none',
                          borderRadius: '4px',
                          color: '#0369a1',
                          fontSize: '10px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '2px',
                        }}
                      >
                        <FiEye size={10} /> View
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Preview Modal */}
      {previewMedia && (
        <div style={modalStyles.overlay} onClick={closePreview}>
          <div style={modalStyles.container} onClick={(e) => e.stopPropagation()}>
            <div style={modalStyles.header}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={modalStyles.title}>{previewMedia.original_file_name}</h3>
                <p style={modalStyles.subtitle}>
                  {previewMedia.step_type?.replace('_', ' ')} • {formatFileSize(previewMedia.file_size)} •{' '}
                  {formatDate(previewMedia.created_at)}
                  {previewMedia.uploaded_by_name && ` • By: ${previewMedia.uploaded_by_name}`}
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <span style={modalStyles.counter}>
                  {previewIdx + 1} / {existingMedia.length}
                </span>
                <button onClick={closePreview} style={modalStyles.closeBtn}>
                  <FiX size={20} />
                </button>
              </div>
            </div>
            <div style={modalStyles.body}>
              {previewIdx > 0 && (
                <button onClick={() => navigatePreview(-1)} style={{ ...modalStyles.navBtn, left: '8px' }}>
                  <FiChevronLeft size={24} />
                </button>
              )}
              {previewIdx < existingMedia.length - 1 && (
                <button onClick={() => navigatePreview(1)} style={{ ...modalStyles.navBtn, right: '8px' }}>
                  <FiChevronRight size={24} />
                </button>
              )}
              <BlobMedia
                key={previewMedia.id}
                src={`${API_URL}/${tier}/jobs/${jobId}/media/${previewMedia.id}`}
                type={previewMedia.media_type}
                alt={previewMedia.original_file_name}
                style={previewMedia.media_type === 'image' ? modalStyles.image : modalStyles.video}
              />
            </div>
            <div style={modalStyles.footer}>
              <button
                onClick={() => {
                  window.open(getMediaUrl(previewMedia), '_blank');
                }}
                style={modalStyles.openTabBtn}
              >
                Open in New Tab
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );

  if (iconModal) {
    const hasMedia = existingMedia.length > 0;
    return (
      <>
        <button
          type="button"
          onClick={() => setIconModalOpen(true)}
          title={
            hasMedia
              ? `${existingMedia.length} inspection photo(s) — click to view`
              : 'Upload inspection photos'
          }
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 32,
            height: 32,
            borderRadius: 6,
            border: `1px solid ${hasMedia ? theme.primary : theme.border}`,
            background: hasMedia ? '#FFF7ED' : '#F9FAFB',
            color: hasMedia ? theme.primary : theme.textSecondary,
            cursor: 'pointer',
            position: 'relative',
            flexShrink: 0,
          }}
        >
          {loadingMedia ? (
            <FiLoader size={15} style={{ animation: 'spin 1s linear infinite' }} />
          ) : (
            <FiImage size={16} />
          )}
          {hasMedia && (
            <span
              style={{
                position: 'absolute',
                top: -4,
                right: -4,
                minWidth: 16,
                height: 16,
                padding: '0 4px',
                borderRadius: 999,
                background: theme.primary,
                color: '#fff',
                fontSize: 9,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1,
                boxShadow: '0 1px 2px rgba(0,0,0,0.15)',
              }}
            >
              {existingMedia.length}
            </span>
          )}
        </button>

        {iconModalOpen && (
          <div style={modalStyles.overlay} onClick={() => setIconModalOpen(false)}>
            <div
              style={{ ...modalStyles.container, maxWidth: 680, width: 'min(94vw, 680px)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={modalStyles.header}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 style={modalStyles.title}>Inspection Photos</h3>
                  <p style={modalStyles.subtitle}>
                    {hasMedia
                      ? `${existingMedia.length} file(s) uploaded — view or add more`
                      : 'No photos yet — upload entry or exit inspection media'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIconModalOpen(false)}
                  style={modalStyles.closeBtn}
                  aria-label="Close"
                >
                  <FiX size={20} />
                </button>
              </div>
              <div style={{ overflow: 'auto', flex: 1, padding: '16px 20px', maxHeight: 'calc(92vh - 72px)' }}>
                {renderFullPanel(true)}
              </div>
            </div>
          </div>
        )}

        <style>{`
          @keyframes spin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
        `}</style>
      </>
    );
  }

  // Compact version
  if (compact) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <input type="file" ref={fileInputRef} onChange={handleFileSelect} accept="image/*,video/*" multiple style={{ display: 'none' }} />
          <button onClick={() => fileInputRef.current?.click()} disabled={uploading} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 12px', background: theme.primary, color: 'white', border: 'none', borderRadius: '4px', fontSize: '12px', fontWeight: 600, cursor: uploading ? 'not-allowed' : 'pointer', opacity: uploading ? 0.6 : 1 }}>
            <FiUpload size={12} />
            {uploading ? 'Uploading...' : 'Upload Photos/Videos'}
          </button>
          {files.length > 0 && <span style={{ fontSize: '11px', color: theme.textSecondary }}>{files.length} file(s) selected</span>}
          {files.length > 0 && (
            <button onClick={handleUpload} disabled={uploading} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 12px', background: theme.success, color: 'white', border: 'none', borderRadius: '4px', fontSize: '12px', fontWeight: 600, cursor: uploading ? 'not-allowed' : 'pointer', opacity: uploading ? 0.6 : 1 }}>
              Confirm Upload
            </button>
          )}
        </div>
        {error && <div style={{ fontSize: '11px', color: theme.error, padding: '4px 8px', background: '#FEE2E2', borderRadius: '4px' }}>{error}</div>}
        {success && <div style={{ fontSize: '11px', color: theme.success, padding: '4px 8px', background: '#D1FAE5', borderRadius: '4px' }}>{success}</div>}
      </div>
    );
  }
  return renderFullPanel(false);
};

const modalStyles = {
  overlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.5)', zIndex: 10000,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    backdropFilter: 'blur(4px)',
  },
  container: {
    background: '#ffffff', borderRadius: '14px', width: '90vw', maxWidth: '920px',
    maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden',
    boxShadow: '0 24px 64px rgba(0,0,0,0.25), 0 0 0 1px rgba(0,0,0,0.06)',
  },
  header: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
    padding: '16px 20px', borderBottom: '1px solid #E5E5E5', flexShrink: 0, background: '#FAFAFA',
  },
  title: {
    margin: 0, fontSize: '14px', fontWeight: 600, color: '#1A1A1A',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  subtitle: {
    margin: '4px 0 0 0', fontSize: '11px', color: '#6B7280', textTransform: 'capitalize',
  },
  counter: {
    fontSize: '11px', color: '#6B7280', background: '#F3F4F6', padding: '3px 10px',
    borderRadius: '10px', fontWeight: 600,
  },
  closeBtn: {
    width: '32px', height: '32px', borderRadius: '8px', background: '#F3F4F6',
    border: 'none', color: '#374151', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  body: {
    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
    position: 'relative', overflow: 'hidden', minHeight: '350px',
    background: '#F9FAFB', padding: '16px',
  },
  navBtn: {
    position: 'absolute', top: '50%', transform: 'translateY(-50%)', zIndex: 2,
    width: '40px', height: '40px', borderRadius: '50%',
    background: 'rgba(255,255,255,0.9)', border: '1px solid #E5E5E5',
    color: '#374151', cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  image: {
    maxWidth: '100%', maxHeight: '72vh', objectFit: 'contain', borderRadius: '6px',
  },
  video: {
    maxWidth: '100%', maxHeight: '72vh', outline: 'none', borderRadius: '6px',
  },
  footer: {
    display: 'flex', justifyContent: 'center', padding: '12px 20px',
    borderTop: '1px solid #E5E5E5', flexShrink: 0, background: '#FAFAFA',
  },
  openTabBtn: {
    padding: '7px 18px', background: '#F3F4F6', color: '#374151',
    border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '12px',
    cursor: 'pointer', fontWeight: 500,
  },
};

export default JobMediaUpload;
