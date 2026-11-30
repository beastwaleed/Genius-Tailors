import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import toast from 'react-hot-toast';
import AdminLayout from '../../components/AdminLayout';
import MarkdownRenderer from '../../components/MarkdownRenderer';

const PRESET_CATEGORIES = [
  'Bespoke Tailoring',
  'Fabric Guide',
  'Style & Trends',
  'Wedding & Festive',
  'Care & Maintenance',
  'Heritage & Craft',
  'Menswear Essentials'
];

export default function AdminBlogs() {
  const [blogs, setBlogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  
  // View states
  const [showForm, setShowForm] = useState(false);
  const [editorViewMode, setEditorViewMode] = useState('split'); // 'split' | 'edit' | 'preview'
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'published' | 'draft'
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Upload loaders
  const [uploadingFeatureImg, setUploadingFeatureImg] = useState(false);
  const [uploadingGalleryImgs, setUploadingGalleryImgs] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    _id: null,
    title: '',
    slug: '',
    category: 'Bespoke Tailoring',
    customCategory: '',
    excerpt: '',
    content: '',
    status: 'draft',
    metaTitle: '',
    metaDescription: '',
    keywords: '',
    featuredImage: '',
    altText: '',
    galleryImages: [] // Array of { url, altText }
  });

  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const textareaRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    fetchBlogs();
    fetchAnalytics();
  }, []);

  const fetchBlogs = async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/blogs?limit=100');
      setBlogs(res.data.blogs || []);
    } catch (error) {
      toast.error('Failed to load articles');
    } finally {
      setLoading(false);
    }
  };

  const fetchAnalytics = async () => {
    try {
      setLoadingAnalytics(true);
      const res = await api.get('/api/admin/blogs/analytics');
      setAnalytics(res.data);
    } catch (error) {
      console.error('Failed to fetch blog analytics:', error);
    } finally {
      setLoadingAnalytics(false);
    }
  };

  // Helper to generate slug from title
  const generateSlug = (text) => {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
  };

  const handleTitleChange = (e) => {
    const newTitle = e.target.value;
    setFormData(prev => ({
      ...prev,
      title: newTitle,
      slug: slugManuallyEdited ? prev.slug : generateSlug(newTitle)
    }));
  };

  const handleSlugChange = (e) => {
    setSlugManuallyEdited(true);
    setFormData(prev => ({
      ...prev,
      slug: generateSlug(e.target.value)
    }));
  };

  const resetForm = () => {
    setFormData({
      _id: null,
      title: '',
      slug: '',
      category: 'Bespoke Tailoring',
      customCategory: '',
      excerpt: '',
      content: '',
      status: 'draft',
      metaTitle: '',
      metaDescription: '',
      keywords: '',
      featuredImage: '',
      altText: '',
      galleryImages: []
    });
    setSlugManuallyEdited(false);
    setShowForm(false);
  };

  const handleEdit = (blog) => {
    const isCustomCat = blog.category && !PRESET_CATEGORIES.includes(blog.category);
    setFormData({
      _id: blog._id,
      title: blog.title || '',
      slug: blog.slug || '',
      category: isCustomCat ? 'Custom' : (blog.category || 'Bespoke Tailoring'),
      customCategory: isCustomCat ? blog.category : '',
      excerpt: blog.excerpt || blog.summary || '',
      content: blog.content || '',
      status: blog.status || 'draft',
      metaTitle: blog.metaTitle || '',
      metaDescription: blog.metaDescription || '',
      keywords: (blog.keywords && blog.keywords.length > 0) 
        ? blog.keywords.join(', ') 
        : (blog.tags ? blog.tags.join(', ') : ''),
      featuredImage: blog.featuredImage || '',
      altText: blog.altText || '',
      galleryImages: blog.galleryImages || []
    });
    setSlugManuallyEdited(true);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id, title) => {
    if (!window.confirm(`Are you sure you want to delete "${title || 'this article'}"? This action cannot be undone.`)) {
      return;
    }
    try {
      await api.delete(`/api/blogs/${id}`);
      toast.success('Article deleted successfully');
      fetchBlogs();
      fetchAnalytics();
    } catch (error) {
      toast.error('Failed to delete article');
    }
  };

  const handleToggleStatus = async (blog) => {
    const newStatus = blog.status === 'published' ? 'draft' : 'published';
    try {
      await api.put(`/api/blogs/${blog._id}`, { status: newStatus });
      toast.success(`Article switched to ${newStatus.toUpperCase()}`);
      setBlogs(prev => prev.map(b => b._id === blog._id ? { ...b, status: newStatus } : b));
      fetchAnalytics();
    } catch (error) {
      toast.error('Failed to change article status');
    }
  };

  // Upload Feature Image
  const handleFeatureImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploadingFeatureImg(true);
    const data = new FormData();
    data.append('image', file);

    try {
      const res = await api.post('/api/upload', data, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const uploadedUrl = res.data.url;
      setFormData(prev => ({
        ...prev,
        featuredImage: uploadedUrl,
        altText: prev.altText || prev.title || 'Genius Tailors Bespoke Article'
      }));
      toast.success('Feature image uploaded!');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to upload feature image');
    } finally {
      setUploadingFeatureImg(false);
      e.target.value = null;
    }
  };

  // Upload Gallery Images
  const handleGalleryImagesUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    setUploadingGalleryImgs(true);
    const data = new FormData();
    files.forEach(f => data.append('images', f));

    try {
      const res = await api.post('/api/upload', data, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      
      const newItems = [];
      if (res.data.files && Array.isArray(res.data.files)) {
        res.data.files.forEach(f => {
          newItems.push({
            url: f.url,
            altText: f.name ? f.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ') : 'Article Gallery Image'
          });
        });
      } else if (res.data.url) {
        newItems.push({
          url: res.data.url,
          altText: 'Article Gallery Image'
        });
      }

      setFormData(prev => ({
        ...prev,
        galleryImages: [...prev.galleryImages, ...newItems]
      }));
      toast.success(`${newItems.length} gallery image(s) uploaded!`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to upload gallery images');
    } finally {
      setUploadingGalleryImgs(false);
      e.target.value = null;
    }
  };

  // Update alt text for a specific gallery image
  const handleGalleryAltChange = (index, newAlt) => {
    setFormData(prev => {
      const updated = [...prev.galleryImages];
      updated[index] = { ...updated[index], altText: newAlt };
      return { ...prev, galleryImages: updated };
    });
  };

  // Remove image from gallery
  const handleRemoveGalleryImage = (index) => {
    setFormData(prev => ({
      ...prev,
      galleryImages: prev.galleryImages.filter((_, i) => i !== index)
    }));
  };

  // Insert image markdown directly into content
  const handleInsertImageToContent = (img) => {
    const alt = img.altText || 'Genius Tailors Craftsmanship';
    const imageMarkdown = `\n\n![${alt}](${img.url})\n\n`;
    
    if (textareaRef.current) {
      const textarea = textareaRef.current;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const currentText = formData.content;
      const newContent = currentText.substring(0, start) + imageMarkdown + currentText.substring(end);
      
      setFormData(prev => ({ ...prev, content: newContent }));
      
      // Refocus and place cursor after inserted image
      setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(start + imageMarkdown.length, start + imageMarkdown.length);
      }, 50);
    } else {
      setFormData(prev => ({ ...prev, content: prev.content + imageMarkdown }));
    }
    toast.success('Image placed into Markdown content!');
  };

  // Copy Image Markdown to Clipboard
  const handleCopyImageMarkdown = (img) => {
    const alt = img.altText || 'Genius Tailors';
    const snippet = `![${alt}](${img.url})`;
    navigator.clipboard.writeText(snippet);
    toast.success('Image Markdown copied to clipboard!');
  };

  // Quick Markdown toolbar inserter
  const insertMarkdownSnippet = (prefix, suffix = '', placeholder = '') => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const currentText = formData.content;
    const selectedText = currentText.substring(start, end) || placeholder;

    const replacement = `${prefix}${selectedText}${suffix}`;
    const newContent = currentText.substring(0, start) + replacement + currentText.substring(end);

    setFormData(prev => ({ ...prev, content: newContent }));

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, start + prefix.length + selectedText.length);
    }, 50);
  };

  // Save / Publish form submission
  const handleSubmit = async (overrideStatus) => {
    if (!formData.title.trim()) {
      toast.error('Article Title is required');
      return;
    }
    if (!formData.content.trim()) {
      toast.error('Article Content cannot be empty');
      return;
    }

    const finalStatus = overrideStatus || formData.status;
    const finalCategory = formData.category === 'Custom' 
      ? (formData.customCategory.trim() || 'General') 
      : formData.category;

    const parsedKeywords = formData.keywords
      .split(',')
      .map(k => k.trim())
      .filter(Boolean);

    const payload = {
      title: formData.title.trim(),
      slug: formData.slug || generateSlug(formData.title),
      category: finalCategory,
      excerpt: formData.excerpt.trim(),
      summary: formData.excerpt.trim(),
      content: formData.content,
      status: finalStatus,
      metaTitle: formData.metaTitle.trim(),
      metaDescription: formData.metaDescription.trim(),
      keywords: parsedKeywords,
      tags: parsedKeywords,
      featuredImage: formData.featuredImage,
      altText: formData.altText.trim(),
      galleryImages: formData.galleryImages
    };

    setSaving(true);
    try {
      if (formData._id) {
        await api.put(`/api/blogs/${formData._id}`, payload);
        toast.success(`Article updated successfully (${finalStatus.toUpperCase()})`);
      } else {
        await api.post('/api/blogs', payload);
        toast.success(finalStatus === 'published' ? 'Article published & customers notified!' : 'Draft article saved successfully!');
      }
      fetchBlogs();
      fetchAnalytics();
      resetForm();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save article');
    } finally {
      setSaving(false);
    }
  };

  // Filtered articles list
  const filteredBlogs = blogs.filter(b => {
    const matchesStatus = statusFilter === 'all' || b.status === statusFilter;
    const matchesCategory = categoryFilter === 'all' || b.category === categoryFilter;
    const query = searchQuery.toLowerCase().trim();
    const matchesSearch = !query || 
      (b.title && b.title.toLowerCase().includes(query)) ||
      (b.slug && b.slug.toLowerCase().includes(query)) ||
      (b.category && b.category.toLowerCase().includes(query)) ||
      (b.tags && b.tags.some(t => t.toLowerCase().includes(query)));
    return matchesStatus && matchesCategory && matchesSearch;
  });

  // Calculate word count & reading time
  const wordCount = (formData.content || '').split(/\s+/).filter(Boolean).length;
  const estimatedReadTime = Math.max(1, Math.ceil(wordCount / 200));

  return (
    <AdminLayout title="Articles & Blog Manager">
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.75rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 className="premium-title" style={{ margin: 0, fontSize: '1.75rem', fontWeight: 800, color: '#0f172a' }}>
            Articles & Editorial Journal
          </h2>
          <p style={{ color: '#64748b', fontSize: '0.9rem', margin: '0.25rem 0 0 0' }}>
            Write, optimize, and publish high-ranking SEO articles with Markdown and image management
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          {showForm ? (
            <button 
              type="button" 
              className="btn btn-outline" 
              onClick={resetForm}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', background: '#fff' }}
            >
              ← Back to All Articles
            </button>
          ) : (
            <button 
              type="button" 
              className="btn btn-primary"
              onClick={() => { resetForm(); setShowForm(true); }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.4rem' }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
              New Article
            </button>
          )}
        </div>
      </div>

      {/* OVERVIEW STATS (When not editing) */}
      {!showForm && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.25rem', marginBottom: '2rem' }}>
          <div style={{ background: '#ffffff', padding: '1.25rem', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
            <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 700, letterSpacing: '0.04em' }}>TOTAL ARTICLES</span>
            <h3 style={{ fontSize: '1.9rem', fontWeight: 800, margin: '0.4rem 0 0.1rem 0', color: '#0f172a' }}>
              {blogs.length}
            </h3>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>In library</span>
          </div>

          <div style={{ background: '#ffffff', padding: '1.25rem', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
            <span style={{ fontSize: '0.8rem', color: '#16a34a', fontWeight: 700, letterSpacing: '0.04em' }}>PUBLISHED</span>
            <h3 style={{ fontSize: '1.9rem', fontWeight: 800, margin: '0.4rem 0 0.1rem 0', color: '#16a34a' }}>
              {blogs.filter(b => b.status === 'published').length}
            </h3>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Live on geniustailors.com</span>
          </div>

          <div style={{ background: '#ffffff', padding: '1.25rem', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
            <span style={{ fontSize: '0.8rem', color: '#f59e0b', fontWeight: 700, letterSpacing: '0.04em' }}>DRAFTS</span>
            <h3 style={{ fontSize: '1.9rem', fontWeight: 800, margin: '0.4rem 0 0.1rem 0', color: '#d97706' }}>
              {blogs.filter(b => b.status === 'draft').length}
            </h3>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Pending review</span>
          </div>

          <div style={{ background: '#ffffff', padding: '1.25rem', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
            <span style={{ fontSize: '0.8rem', color: '#2563eb', fontWeight: 700, letterSpacing: '0.04em' }}>TOTAL READS</span>
            <h3 style={{ fontSize: '1.9rem', fontWeight: 800, margin: '0.4rem 0 0.1rem 0', color: '#2563eb' }}>
              {loadingAnalytics ? '...' : (analytics?.totalViews || 0).toLocaleString()}
            </h3>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Reader visits tracked</span>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 1. ARTICLE LIST PAGE */}
      {/* ============================================================== */}
      {!showForm && (
        <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 2px 10px rgba(0,0,0,0.02)', overflow: 'hidden' }}>
          
          {/* Controls Bar: Search & Status Filters */}
          <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            
            {/* Search Input */}
            <div style={{ position: 'relative', minWidth: '320px', flex: 1, maxWidth: '480px' }}>
              <input 
                type="text"
                placeholder="Search articles by title, slug, tag, or category..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.65rem 1rem 0.65rem 2.4rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.9rem',
                  outline: 'none',
                  background: '#f8fafc'
                }}
              />
              <svg 
                width="16" 
                height="16" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="#94a3b8" 
                strokeWidth="2" 
                style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
              >
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  style={{ position: 'absolute', right: '0.75rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '0.85rem' }}
                >
                  ✕
                </button>
              )}
            </div>

            {/* Status Tabs */}
            <div style={{ display: 'inline-flex', background: '#f1f5f9', borderRadius: '8px', padding: '0.25rem', gap: '0.25rem' }}>
              <button 
                type="button"
                onClick={() => setStatusFilter('all')}
                style={{
                  padding: '0.45rem 0.85rem',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: statusFilter === 'all' ? '#ffffff' : 'transparent',
                  color: statusFilter === 'all' ? '#0f172a' : '#64748b',
                  boxShadow: statusFilter === 'all' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none'
                }}
              >
                All ({blogs.length})
              </button>
              <button 
                type="button"
                onClick={() => setStatusFilter('published')}
                style={{
                  padding: '0.45rem 0.85rem',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: statusFilter === 'published' ? '#ffffff' : 'transparent',
                  color: statusFilter === 'published' ? '#16a34a' : '#64748b',
                  boxShadow: statusFilter === 'published' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none'
                }}
              >
                Published ({blogs.filter(b => b.status === 'published').length})
              </button>
              <button 
                type="button"
                onClick={() => setStatusFilter('draft')}
                style={{
                  padding: '0.45rem 0.85rem',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: statusFilter === 'draft' ? '#ffffff' : 'transparent',
                  color: statusFilter === 'draft' ? '#d97706' : '#64748b',
                  boxShadow: statusFilter === 'draft' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none'
                }}
              >
                Drafts ({blogs.filter(b => b.status === 'draft').length})
              </button>
            </div>
          </div>

          {/* Table View */}
          {loading ? (
            <div style={{ padding: '3.5rem', textAlign: 'center', color: '#64748b' }}>
              <p>Loading articles library...</p>
            </div>
          ) : filteredBlogs.length === 0 ? (
            <div style={{ padding: '4rem 1.5rem', textAlign: 'center', color: '#64748b' }}>
              <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>✍️</div>
              <h3 style={{ color: '#0f172a', marginBottom: '0.5rem' }}>No articles found</h3>
              <p style={{ maxWidth: '400px', margin: '0 auto 1.5rem', fontSize: '0.9rem' }}>
                {searchQuery ? `No articles matching "${searchQuery}". Try a different keyword.` : 'Start writing your first article or guide for Genius Tailors!'}
              </p>
              <button 
                type="button" 
                className="btn btn-primary"
                onClick={() => { resetForm(); setShowForm(true); }}
              >
                + Create New Article
              </button>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    <th style={{ padding: '1rem 1.25rem' }}>Article Details</th>
                    <th style={{ padding: '1rem' }}>Category</th>
                    <th style={{ padding: '1rem' }}>Status</th>
                    <th style={{ padding: '1rem' }}>Reads</th>
                    <th style={{ padding: '1rem' }}>Engagement</th>
                    <th style={{ padding: '1rem' }}>Created</th>
                    <th style={{ padding: '1rem 1.25rem', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBlogs.map(blog => (
                    <tr 
                      key={blog._id} 
                      style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s ease' }}
                      onMouseEnter={e => e.currentTarget.style.background = '#fafaf9'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      {/* Title + Thumbnail + Slug */}
                      <td style={{ padding: '1rem 1.25rem', maxWidth: '340px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                          {blog.featuredImage ? (
                            <img 
                              src={blog.featuredImage} 
                              alt="" 
                              style={{ width: '48px', height: '48px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0, border: '1px solid #e2e8f0' }} 
                            />
                          ) : (
                            <div style={{ width: '48px', height: '48px', borderRadius: '8px', background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: '1.2rem', flexShrink: 0 }}>
                              📄
                            </div>
                          )}
                          <div style={{ overflow: 'hidden' }}>
                            <div style={{ fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={blog.title}>
                              {blog.title}
                            </div>
                            <div style={{ fontSize: '0.78rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              /{blog.slug}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td style={{ padding: '1rem' }}>
                        <span style={{ 
                          background: '#fef3c7', 
                          color: '#92400e', 
                          padding: '0.2rem 0.55rem', 
                          borderRadius: '4px', 
                          fontSize: '0.75rem', 
                          fontWeight: 700,
                          whiteSpace: 'nowrap'
                        }}>
                          {blog.category || 'Bespoke Tailoring'}
                        </span>
                      </td>

                      {/* Status + 1-Click Toggle */}
                      <td style={{ padding: '1rem' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{
                            padding: '0.25rem 0.65rem',
                            borderRadius: '99px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            letterSpacing: '0.02em',
                            background: blog.status === 'published' ? '#dcfce7' : '#f1f5f9',
                            color: blog.status === 'published' ? '#166534' : '#64748b'
                          }}>
                            {blog.status === 'published' ? '● Published' : '○ Draft'}
                          </span>
                          
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(blog)}
                            title={blog.status === 'published' ? 'Click to unpublish (switch to draft)' : 'Click to publish article immediately'}
                            style={{
                              background: 'none',
                              border: '1px solid #cbd5e1',
                              borderRadius: '4px',
                              padding: '0.15rem 0.45rem',
                              fontSize: '0.72rem',
                              cursor: 'pointer',
                              color: '#475569'
                            }}
                          >
                            {blog.status === 'published' ? 'Draft' : 'Publish'}
                          </button>
                        </div>
                      </td>

                      {/* Reads */}
                      <td style={{ padding: '1rem', fontWeight: 600, color: '#0f172a' }}>
                        {(blog.viewsCount || 0).toLocaleString()}
                      </td>

                      {/* Engagement */}
                      <td style={{ padding: '1rem', color: '#64748b', fontSize: '0.82rem' }}>
                        <span style={{ color: '#dc2626', fontWeight: 600 }}>♥ {blog.likesCount || 0}</span>
                        <span style={{ margin: '0 0.35rem' }}>•</span>
                        <span style={{ color: '#2563eb', fontWeight: 600 }}>↗ {blog.sharesCount || 0}</span>
                      </td>

                      {/* Created Date */}
                      <td style={{ padding: '1rem', color: '#64748b', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                        {new Date(blog.createdAt).toLocaleDateString()}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '1rem 1.25rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                          <button 
                            type="button"
                            onClick={() => handleEdit(blog)}
                            className="btn btn-outline"
                            style={{ padding: '0.3rem 0.7rem', fontSize: '0.82rem', borderRadius: '6px' }}
                          >
                            Edit
                          </button>
                          
                          {blog.status === 'published' && (
                            <button
                              type="button"
                              onClick={() => window.open(`/blog/${blog.slug}`, '_blank')}
                              className="btn btn-outline"
                              style={{ padding: '0.3rem 0.7rem', fontSize: '0.82rem', borderRadius: '6px', color: '#0284c7', borderColor: '#bae6fd' }}
                              title="Preview live article in new tab"
                            >
                              View
                            </button>
                          )}

                          <button 
                            type="button"
                            onClick={() => handleDelete(blog._id, blog.title)}
                            className="btn btn-outline"
                            style={{ padding: '0.3rem 0.7rem', fontSize: '0.82rem', borderRadius: '6px', color: '#dc2626', borderColor: '#fecaca' }}
                            title="Delete article"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. SIMPLE MARKDOWN ARTICLE EDITOR WITH LIVE PREVIEW */}
      {/* ============================================================== */}
      {showForm && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 340px', gap: '1.75rem', alignItems: 'start' }}>
          
          {/* Main Left Column: Article Details & Large Markdown Editor */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            
            {/* Title & Basic Information Card */}
            <div style={{ background: '#ffffff', padding: '1.75rem', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.02)' }}>
              
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>
                  {formData._id ? 'Edit Article' : 'Compose New Article'}
                </h3>
                <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                  {wordCount} words • ~{estimatedReadTime} min read
                </span>
              </div>

              {/* Title Input */}
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="form-label" style={{ fontWeight: 700, color: '#0f172a' }}>
                  Article Title <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input 
                  type="text"
                  className="form-input"
                  required
                  placeholder="e.g. The Ultimate Guide to Bespoke Kameez Shalwar in Pakistan (2026)"
                  value={formData.title}
                  onChange={handleTitleChange}
                  style={{ fontSize: '1.05rem', fontWeight: 600 }}
                />
              </div>

              {/* URL Slug & Category Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
                {/* URL Slug */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    URL Slug
                  </label>
                  <input 
                    type="text"
                    className="form-input"
                    value={formData.slug}
                    onChange={handleSlugChange}
                    placeholder="auto-generated-from-title"
                  />
                  <span style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem', display: 'block' }}>
                    Preview: geniustailors.com/blog/<strong>{formData.slug || 'slug'}</strong>
                  </span>
                </div>

                {/* Category Selection */}
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    Category
                  </label>
                  <select 
                    className="form-input"
                    value={formData.category}
                    onChange={e => setFormData({ ...formData, category: e.target.value })}
                  >
                    {PRESET_CATEGORIES.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                    <option value="Custom">+ Custom Category...</option>
                  </select>

                  {formData.category === 'Custom' && (
                    <input 
                      type="text"
                      className="form-input"
                      placeholder="Type custom category name..."
                      value={formData.customCategory}
                      onChange={e => setFormData({ ...formData, customCategory: e.target.value })}
                      style={{ marginTop: '0.5rem' }}
                    />
                  )}
                </div>
              </div>

              {/* Excerpt / Summary */}
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 600 }}>
                  Excerpt / Short Summary
                </label>
                <textarea 
                  className="form-input"
                  rows="2"
                  placeholder="A concise 1-2 sentence hook for search snippets, article cards, and social sharing..."
                  value={formData.excerpt}
                  onChange={e => setFormData({ ...formData, excerpt: e.target.value })}
                />
              </div>
            </div>

            {/* Markdown Content Editor & Live Preview Card */}
            <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.02)', overflow: 'hidden' }}>
              
              {/* Editor Top Toolbar: View Switcher & Formatting Actions */}
              <div style={{ padding: '0.85rem 1.25rem', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                
                {/* Formatting Quick Insert Buttons */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('**', '**', 'bold text')} 
                    title="Bold"
                    style={toolbarBtnStyle}
                  >
                    <strong>B</strong>
                  </button>
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('*', '*', 'italic text')} 
                    title="Italic"
                    style={toolbarBtnStyle}
                  >
                    <em>I</em>
                  </button>
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('## ', '', 'Section Heading')} 
                    title="Heading 2"
                    style={toolbarBtnStyle}
                  >
                    H2
                  </button>
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('### ', '', 'Subsection Title')} 
                    title="Heading 3"
                    style={toolbarBtnStyle}
                  >
                    H3
                  </button>
                  <span style={{ width: '1px', height: '20px', background: '#cbd5e1', margin: '0 0.2rem' }} />
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('- ', '', 'List item')} 
                    title="Bullet List"
                    style={toolbarBtnStyle}
                  >
                    • List
                  </button>
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('1. ', '', 'First item')} 
                    title="Numbered List"
                    style={toolbarBtnStyle}
                  >
                    1. List
                  </button>
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('> ', '', 'Insightful quote or tailor note')} 
                    title="Blockquote"
                    style={toolbarBtnStyle}
                  >
                    “ Quote
                  </button>
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('[', '](https://geniustailors.com/services)', 'Explore Tailoring Services')} 
                    title="Insert Link"
                    style={toolbarBtnStyle}
                  >
                    🔗 Link
                  </button>
                  <span style={{ width: '1px', height: '20px', background: '#cbd5e1', margin: '0 0.2rem' }} />
                  
                  {/* Table Template Button */}
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('\n\n| Fabric Family | Best Season | Characteristics |\n|---|---|---|\n| Egyptian Cotton | Summer | Breathable & silky luster |\n| Tropical Wool | Autumn / Winter | Wrinkle-free structure |\n\n', '')} 
                    title="Insert Table Template"
                    style={{ ...toolbarBtnStyle, color: '#0369a1', borderColor: '#bae6fd' }}
                  >
                    ⊞ Table
                  </button>

                  {/* CTA Box Template Button */}
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('\n\n> ### Ready to Experience Bespoke Tailoring?\n> Skip crowded markets and ill-fitting garments. Save your measurements once on Genius Tailors and enjoy master-crafted fits delivered to your doorstep nationwide.\n> \n> 👉 **[Explore Our Services & Pricing](https://geniustailors.com/services)**\n\n', '')} 
                    title="Insert CTA Highlight Box"
                    style={{ ...toolbarBtnStyle, color: '#92400e', borderColor: '#fde68a' }}
                  >
                    ★ CTA Box
                  </button>

                  {/* FAQ Block Template Button */}
                  <button 
                    type="button" 
                    onClick={() => insertMarkdownSnippet('\n\n### Frequently Asked Questions\n\n**Q: How do I submit my measurements online?**\nA: Simply use our visual measuring guide or select your favorite ready-to-wear size. Your dimensions are saved in your digital profile forever.\n\n**Q: What is the turnaround time for bespoke stitching?**\nA: Our master tailors complete stitching within 5 to 7 working days, followed by doorstep dispatch via PostEx.\n\n', '')} 
                    title="Insert FAQ Section Template"
                    style={{ ...toolbarBtnStyle, color: '#15803d', borderColor: '#bbf7d0' }}
                  >
                    ? FAQ
                  </button>
                </div>

                {/* View Mode Switcher (Edit | Split | Live Preview) */}
                <div style={{ display: 'inline-flex', background: '#e2e8f0', borderRadius: '6px', padding: '0.2rem', gap: '0.15rem' }}>
                  <button 
                    type="button"
                    onClick={() => setEditorViewMode('edit')}
                    style={{
                      padding: '0.35rem 0.75rem',
                      borderRadius: '4px',
                      border: 'none',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: editorViewMode === 'edit' ? '#ffffff' : 'transparent',
                      color: editorViewMode === 'edit' ? '#0f172a' : '#64748b'
                    }}
                  >
                    Write (Editor)
                  </button>
                  <button 
                    type="button"
                    onClick={() => setEditorViewMode('split')}
                    style={{
                      padding: '0.35rem 0.75rem',
                      borderRadius: '4px',
                      border: 'none',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: editorViewMode === 'split' ? '#ffffff' : 'transparent',
                      color: editorViewMode === 'split' ? '#0f172a' : '#64748b'
                    }}
                  >
                    Split View
                  </button>
                  <button 
                    type="button"
                    onClick={() => setEditorViewMode('preview')}
                    style={{
                      padding: '0.35rem 0.75rem',
                      borderRadius: '4px',
                      border: 'none',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: editorViewMode === 'preview' ? '#ffffff' : 'transparent',
                      color: editorViewMode === 'preview' ? '#0f172a' : '#64748b'
                    }}
                  >
                    Live Preview
                  </button>
                </div>
              </div>

              {/* Editor Workspace: Split or Single View */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: editorViewMode === 'split' ? '1fr 1fr' : '1fr',
                minHeight: '520px'
              }}>
                {/* Markdown Input Area */}
                {(editorViewMode === 'edit' || editorViewMode === 'split') && (
                  <div style={{ padding: '1.25rem', borderRight: editorViewMode === 'split' ? '1px solid #e2e8f0' : 'none', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', color: '#64748b', fontSize: '0.78rem' }}>
                      <span>MARKDOWN INPUT (Paste your article text here)</span>
                      <span>Supports GitHub Flavored Markdown</span>
                    </div>
                    <textarea 
                      ref={textareaRef}
                      value={formData.content}
                      onChange={e => setFormData({ ...formData, content: e.target.value })}
                      placeholder="# Article Headline&#10;&#10;Write or paste your article in Markdown here...&#10;&#10;## Introduction&#10;Describe your topic...&#10;&#10;Use the toolbar above or gallery image insert buttons."
                      style={{
                        flex: 1,
                        width: '100%',
                        minHeight: '480px',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        padding: '1rem',
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
                        fontSize: '0.92rem',
                        lineHeight: 1.6,
                        color: '#1e293b',
                        background: '#fafafa',
                        resize: 'vertical',
                        outline: 'none'
                      }}
                    />
                  </div>
                )}

                {/* Live Preview Area */}
                {(editorViewMode === 'preview' || editorViewMode === 'split') && (
                  <div style={{ padding: '1.5rem', overflowY: 'auto', maxHeight: '720px', background: '#ffffff' }}>
                    <div style={{ borderBottom: '1px solid #f1f5f9', paddingBottom: '0.75rem', marginBottom: '1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        LIVE FORMATTED PREVIEW
                      </span>
                      <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600 }}>
                        ● Exact Website Rendering
                      </span>
                    </div>

                    {/* Rendered Title & Category */}
                    {formData.title && (
                      <div style={{ marginBottom: '1.5rem' }}>
                        <span style={{ background: '#fef3c7', color: '#92400e', padding: '0.2rem 0.6rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase' }}>
                          {formData.category === 'Custom' ? (formData.customCategory || 'General') : formData.category}
                        </span>
                        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', margin: '0.75rem 0 0.5rem 0', color: '#0f172a', lineHeight: 1.25 }}>
                          {formData.title}
                        </h1>
                        {formData.excerpt && (
                          <p style={{ fontSize: '1.05rem', color: '#475569', fontStyle: 'italic', margin: 0 }}>
                            {formData.excerpt}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Featured Image in Preview */}
                    {formData.featuredImage && (
                      <figure style={{ margin: '0 0 2rem 0' }}>
                        <img 
                          src={formData.featuredImage} 
                          alt={formData.altText || formData.title}
                          style={{ width: '100%', maxHeight: '360px', objectFit: 'cover', borderRadius: '10px' }}
                        />
                      </figure>
                    )}

                    {/* Markdown Renderer with GFM tables, quotes, headings, links */}
                    <MarkdownRenderer content={formData.content} />
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions Bar */}
            <div style={{ background: '#ffffff', padding: '1.25rem 1.75rem', borderRadius: '12px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <button 
                type="button" 
                className="btn btn-outline"
                onClick={resetForm}
              >
                Cancel & Exit
              </button>

              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button 
                  type="button" 
                  className="btn btn-outline"
                  disabled={saving}
                  onClick={() => handleSubmit('draft')}
                  style={{ background: '#f8fafc' }}
                >
                  {saving ? 'Saving...' : 'Save as Draft'}
                </button>
                <button 
                  type="button" 
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={() => handleSubmit('published')}
                  style={{ padding: '0.65rem 1.75rem' }}
                >
                  {saving ? 'Publishing...' : (formData._id ? 'Update & Publish' : 'Publish Article Now')}
                </button>
              </div>
            </div>
          </div>

          {/* Right Sidebar Column: Publishing, Media & SEO Settings */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            
            {/* 1. Publish Controls Box */}
            <div style={{ background: '#ffffff', padding: '1.5rem', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.02)' }}>
              <h4 style={{ margin: '0 0 1rem 0', fontSize: '1rem', fontWeight: 800, color: '#0f172a', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
                Publish Status
              </h4>

              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="form-label" style={{ fontWeight: 600 }}>Status</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  <button 
                    type="button"
                    onClick={() => setFormData({ ...formData, status: 'draft' })}
                    style={{
                      padding: '0.6rem',
                      borderRadius: '6px',
                      border: formData.status === 'draft' ? '2px solid #d97706' : '1px solid #cbd5e1',
                      background: formData.status === 'draft' ? '#fef3c7' : '#ffffff',
                      color: formData.status === 'draft' ? '#92400e' : '#475569',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Draft
                  </button>
                  <button 
                    type="button"
                    onClick={() => setFormData({ ...formData, status: 'published' })}
                    style={{
                      padding: '0.6rem',
                      borderRadius: '6px',
                      border: formData.status === 'published' ? '2px solid #16a34a' : '1px solid #cbd5e1',
                      background: formData.status === 'published' ? '#dcfce7' : '#ffffff',
                      color: formData.status === 'published' ? '#166534' : '#475569',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Published
                  </button>
                </div>
              </div>

              <button 
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={() => handleSubmit()}
                style={{ width: '100%', padding: '0.75rem' }}
              >
                {saving ? 'Saving...' : (formData._id ? 'Update Article' : 'Save Article')}
              </button>
            </div>

            {/* 2. Feature Image Section (Single Image + Alt Text) */}
            <div style={{ background: '#ffffff', padding: '1.5rem', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.02)' }}>
              <h4 style={{ margin: '0 0 1rem 0', fontSize: '1rem', fontWeight: 800, color: '#0f172a', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
                1. Feature Image (Primary)
              </h4>
              
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="form-label" style={{ fontWeight: 600 }}>Image File</label>
                
                <label 
                  className="btn btn-outline" 
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    gap: '0.5rem',
                    width: '100%', 
                    cursor: uploadingFeatureImg ? 'not-allowed' : 'pointer',
                    background: '#f8fafc',
                    padding: '0.65rem'
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                  {uploadingFeatureImg ? 'Uploading...' : 'Upload Feature Image'}
                  <input 
                    type="file"
                    accept="image/*"
                    onChange={handleFeatureImageUpload}
                    disabled={uploadingFeatureImg}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>

              {formData.featuredImage ? (
                <div style={{ marginBottom: '1rem' }}>
                  <div style={{ position: 'relative', borderRadius: '8px', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
                    <img 
                      src={formData.featuredImage} 
                      alt="Feature Preview" 
                      style={{ width: '100%', height: '140px', objectFit: 'cover', display: 'block' }} 
                    />
                    <button 
                      type="button"
                      onClick={() => setFormData({ ...formData, featuredImage: '' })}
                      style={{ position: 'absolute', top: '6px', right: '6px', background: 'rgba(0,0,0,0.7)', color: '#ffffff', border: 'none', borderRadius: '50%', width: '24px', height: '24px', cursor: 'pointer', fontSize: '0.8rem' }}
                      title="Remove feature image"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ) : (
                <div className="form-group" style={{ marginBottom: '1rem' }}>
                  <label className="form-label" style={{ fontSize: '0.78rem', color: '#64748b' }}>Or paste image URL:</label>
                  <input 
                    type="text"
                    className="form-input"
                    placeholder="https://..."
                    value={formData.featuredImage}
                    onChange={e => setFormData({ ...formData, featuredImage: e.target.value })}
                    style={{ fontSize: '0.85rem' }}
                  />
                </div>
              )}

              {/* Feature Image Alt Text */}
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                  Feature Image Alt Text (SEO)
                </label>
                <input 
                  type="text"
                  className="form-input"
                  placeholder="e.g. Bespoke Kameez Shalwar Hand-stitched Collar"
                  value={formData.altText}
                  onChange={e => setFormData({ ...formData, altText: e.target.value })}
                  style={{ fontSize: '0.88rem' }}
                />
              </div>
            </div>

            {/* 3. Gallery Images Section (Multiple Images + One-Click Content Insertion) */}
            <div style={{ background: '#ffffff', padding: '1.5rem', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.02)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
                <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                  2. Gallery & In-Article Media
                </h4>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  {formData.galleryImages.length} images
                </span>
              </div>

              <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0 0 1rem 0' }}>
                Upload multiple images. Click <strong>Insert into Content</strong> to drop any photo directly into your Markdown article.
              </p>

              {/* Multi-Upload Button */}
              <label 
                className="btn btn-outline" 
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  gap: '0.5rem',
                  width: '100%', 
                  cursor: uploadingGalleryImgs ? 'not-allowed' : 'pointer',
                  background: '#f8fafc',
                  padding: '0.65rem',
                  marginBottom: '1rem'
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                {uploadingGalleryImgs ? 'Uploading Files...' : '+ Upload Gallery Images'}
                <input 
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleGalleryImagesUpload}
                  disabled={uploadingGalleryImgs}
                  style={{ display: 'none' }}
                />
              </label>

              {/* Gallery Items List */}
              {formData.galleryImages.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', maxHeight: '360px', overflowY: 'auto' }}>
                  {formData.galleryImages.map((img, idx) => (
                    <div 
                      key={idx}
                      style={{
                        padding: '0.75rem',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                        background: '#fafafa',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem'
                      }}
                    >
                      <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center' }}>
                        <img 
                          src={img.url} 
                          alt="" 
                          style={{ width: '48px', height: '48px', borderRadius: '6px', objectFit: 'cover', flexShrink: 0, border: '1px solid #e2e8f0' }} 
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <input 
                            type="text"
                            placeholder="Alt text for SEO..."
                            value={img.altText}
                            onChange={e => handleGalleryAltChange(idx, e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.35rem 0.5rem',
                              borderRadius: '4px',
                              border: '1px solid #cbd5e1',
                              fontSize: '0.8rem',
                              background: '#ffffff'
                            }}
                          />
                        </div>
                        <button 
                          type="button"
                          onClick={() => handleRemoveGalleryImage(idx)}
                          style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', padding: '0.25rem', fontSize: '1rem' }}
                          title="Remove image"
                        >
                          ✕
                        </button>
                      </div>

                      {/* Insertion & Copy Action Buttons */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                        <button 
                          type="button"
                          onClick={() => handleInsertImageToContent(img)}
                          className="btn btn-primary"
                          style={{ padding: '0.35rem', fontSize: '0.78rem', borderRadius: '4px' }}
                          title="Insert Markdown directly into article text"
                        >
                          ⬇ Insert in Text
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleCopyImageMarkdown(img)}
                          className="btn btn-outline"
                          style={{ padding: '0.35rem', fontSize: '0.78rem', borderRadius: '4px', background: '#fff' }}
                          title="Copy ![alt](url) to clipboard"
                        >
                          📋 Copy Tag
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 4. SEO Metadata & Character Counters */}
            <div style={{ background: '#ffffff', padding: '1.5rem', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.02)' }}>
              <h4 style={{ margin: '0 0 1rem 0', fontSize: '1rem', fontWeight: 800, color: '#0f172a', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
                3. SEO Meta Tags & Keywords
              </h4>

              {/* Meta Title with Character Counter (up to 60) */}
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label className="form-label" style={{ fontWeight: 600, margin: 0, fontSize: '0.85rem' }}>
                    Meta Title
                  </label>
                  <span style={{ 
                    fontSize: '0.72rem', 
                    fontWeight: 700,
                    padding: '0.1rem 0.4rem',
                    borderRadius: '4px',
                    background: formData.metaTitle.length > 60 ? '#fee2e2' : (formData.metaTitle.length > 0 ? '#dcfce7' : '#f1f5f9'),
                    color: formData.metaTitle.length > 60 ? '#b91c1c' : (formData.metaTitle.length > 0 ? '#15803d' : '#64748b')
                  }}>
                    {formData.metaTitle.length} / 60
                  </span>
                </div>
                <input 
                  type="text"
                  className="form-input"
                  placeholder="e.g. Bespoke Tailoring Guide | Genius Tailors Pakistan"
                  value={formData.metaTitle}
                  onChange={e => setFormData({ ...formData, metaTitle: e.target.value })}
                  style={{ fontSize: '0.88rem' }}
                />
                <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block', marginTop: '0.2rem' }}>
                  Optimal: 50–60 characters. Displayed on Google SERPs.
                </span>
              </div>

              {/* Meta Description with Character Counter (150-160 chars) */}
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label className="form-label" style={{ fontWeight: 600, margin: 0, fontSize: '0.85rem' }}>
                    Meta Description
                  </label>
                  <span style={{ 
                    fontSize: '0.72rem', 
                    fontWeight: 700,
                    padding: '0.1rem 0.4rem',
                    borderRadius: '4px',
                    background: formData.metaDescription.length > 160 ? '#fee2e2' : (formData.metaDescription.length >= 120 ? '#dcfce7' : '#fef3c7'),
                    color: formData.metaDescription.length > 160 ? '#b91c1c' : (formData.metaDescription.length >= 120 ? '#15803d' : '#b45309')
                  }}>
                    {formData.metaDescription.length} / 160
                  </span>
                </div>
                <textarea 
                  className="form-input"
                  rows="3"
                  placeholder="Discover master craftsmanship, seasonal fabric guides, and custom fitting tips from Genius Tailors. Order online with nationwide delivery."
                  value={formData.metaDescription}
                  onChange={e => setFormData({ ...formData, metaDescription: e.target.value })}
                  style={{ fontSize: '0.88rem' }}
                />
                <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block', marginTop: '0.2rem' }}>
                  Optimal: 150–160 characters. Truncated if over 160.
                </span>
              </div>

              {/* Keywords / Tags */}
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                  Keywords / Tags (comma separated)
                </label>
                <input 
                  type="text"
                  className="form-input"
                  placeholder="kameez shalwar, bespoke tailor, pakistan, fabric"
                  value={formData.keywords}
                  onChange={e => setFormData({ ...formData, keywords: e.target.value })}
                  style={{ fontSize: '0.88rem' }}
                />
                
                {/* Keywords Tag Chips */}
                {formData.keywords && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.5rem' }}>
                    {formData.keywords.split(',').map((k, idx) => {
                      const trimmed = k.trim();
                      if (!trimmed) return null;
                      return (
                        <span 
                          key={idx}
                          style={{
                            background: '#f1f5f9',
                            color: '#334155',
                            padding: '0.15rem 0.5rem',
                            borderRadius: '4px',
                            fontSize: '0.72rem',
                            fontWeight: 600
                          }}
                        >
                          #{trimmed}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

          </div>

        </div>
      )}

    </AdminLayout>
  );
}

// Inline styling helper for markdown toolbar buttons
const toolbarBtnStyle = {
  background: '#ffffff',
  border: '1px solid #cbd5e1',
  borderRadius: '4px',
  padding: '0.3rem 0.55rem',
  fontSize: '0.82rem',
  cursor: 'pointer',
  color: '#334155',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: '28px'
};
