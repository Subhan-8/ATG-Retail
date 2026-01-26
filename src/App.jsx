import React, { useState } from 'react';
import NewItemForm from './components/NewItemForm';
import ProductList from './components/ProductList';
import ProductDetails from './components/ProductDetails';
import './App.css';

function App() {
  const [activeTab, setActiveTab] = useState('new-item');
  const [selectedProduct, setSelectedProduct] = useState(null);

  // Function to handle switching to details view
  const handleViewDetails = (product) => {
    setSelectedProduct(product);
    setActiveTab('product-details');
  };

  // Function to switch back to list
  const handleBackToList = () => {
    setSelectedProduct(null);
    setActiveTab('products');
  };

  return (
    <div className="app-container">
      {/* Sidebar Navigation */}
      <aside className="app-sidebar">
        <div className="sidebar-header">
          <div className="logo-text">
            <span className="brand-main">ATG</span>
            <span className="brand-sub">Al-Touheed</span>
          </div>
        </div>
        
        <nav className="sidebar-nav">
          <button 
            className={`nav-item ${activeTab === 'new-item' ? 'active' : ''}`}
            onClick={() => setActiveTab('new-item')}
          >
            <span className="icon">📝</span> New Item
          </button>
          <button 
            className={`nav-item ${activeTab === 'products' ? 'active' : ''} ${activeTab === 'product-details' ? 'active-parent' : ''}`}
            onClick={() => setActiveTab('products')}
          >
            <span className="icon">📦</span> Stock List
          </button>
        </nav>

        <div className="sidebar-footer">
          <small>v1.0.0</small>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="app-main-content">
        {activeTab === 'new-item' && <NewItemForm />}
        {activeTab === 'products' && <ProductList onViewDetails={handleViewDetails} />}
        {activeTab === 'product-details' && selectedProduct && (
          <ProductDetails 
            product={selectedProduct} 
            onBack={handleBackToList} 
          />
        )}
      </main>
    </div>
  );
}

export default App;
