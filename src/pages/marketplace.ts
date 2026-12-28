/**
 * SelectCareOS™ Smart Health Marketplace
 * Commission-Based Partner Monetization
 */

import { siteBar } from './site-bar'
import { bottomNavStyles, getUnifiedBottomNav } from '../components/bottom-nav'

export const MARKETPLACE_PRODUCTS = {
  categories: [
    { id: 'devices', name: 'Health Devices', icon: 'heartbeat', commission: 15 },
    { id: 'supplements', name: 'Supplements', icon: 'pills', commission: 20 },
    { id: 'fitness', name: 'Fitness Gear', icon: 'dumbbell', commission: 12 },
    { id: 'wellness', name: 'Wellness', icon: 'spa', commission: 18 },
    { id: 'nutrition', name: 'Nutrition', icon: 'apple-alt', commission: 15 },
    { id: 'skincare', name: 'Skincare', icon: 'pump-soap', commission: 22 },
  ],
  featured: [
    { id: 'selecttech-watch', name: 'SelectTech Pro Watch', price: 299, category: 'devices', image: 'watch' },
    { id: 'bp-monitor', name: 'Smart Blood Pressure Monitor', price: 89, category: 'devices', image: 'bp' },
    { id: 'smart-scale', name: 'Body Composition Scale', price: 79, category: 'devices', image: 'scale' },
    { id: 'vitamin-d', name: 'Premium Vitamin D3+K2', price: 29, category: 'supplements', image: 'vitamin' },
    { id: 'omega3', name: 'Ultra Omega-3 Fish Oil', price: 34, category: 'supplements', image: 'omega' },
    { id: 'collagen', name: 'Marine Collagen Peptides', price: 45, category: 'skincare', image: 'collagen', badge: 'NEW' },
  ],
};

export const marketplacePage = () => `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Health Marketplace | German Select</title>
    <link rel="stylesheet" href="/static/vendor/inter/inter.css">
    <link rel="stylesheet" href="/static/vendor/fontawesome/css/all.min.css">
    <style>
        :root {
            --navy: #1A1A2E;
            --gold: #C9A227;
            --cream: #F8F6F0;
        }
        body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: var(--cream); padding-bottom: 100px; }
        .bg-navy { background-color: var(--navy); }
        .bg-gold { background-color: var(--gold); }
        .text-navy { color: var(--navy); }
        .text-gold { color: var(--gold); }
        .card { background: white; border-radius: 16px; box-shadow: 0 4px 20px rgba(26, 26, 46, 0.08); overflow: hidden; }
        .product-card:hover { transform: translateY(-4px); transition: transform 0.2s; }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
    </style>
    <link rel="stylesheet" href="/static/site.css">
</head>
<body>
    ${siteBar()}
    <!-- Header -->
    <header class="bg-navy px-5 pt-12 pb-6">
        <div class="flex justify-between items-center mb-4">
            <a href="/" class="text-gold"><i class="fas fa-arrow-left"></i></a>
            <h1 class="text-white text-lg font-bold">Health Marketplace</h1>
            <span></span>
        </div>
    </header>
    
    <main class="px-5 py-6 space-y-6">
        <p role="note" class="card p-4 text-sm text-gray-700 border-l-4 border-gold"><i class="fas fa-info-circle text-gold mr-2"></i>This shop is a preview. Nothing can be ordered here yet. Write to info@germanselect.org if a product interests you.</p>
        
        <!-- Featured Banner -->
        <div class="card bg-gradient-to-r from-navy to-blue-800 p-6 text-white">
            <div class="flex items-center justify-between">
                <div>
                    <span class="text-xs bg-gold text-navy px-2 py-1 rounded-full font-bold">BUNDLE</span>
                    <h2 class="text-2xl font-bold mt-2">SelectTech Pro Bundle</h2>
                    <p class="text-white/70 text-sm mt-1">Watch + Scale + BP Monitor</p>
                    <div class="mt-3">
                        <span class="text-gold text-2xl font-bold">€399</span>
                    </div>
                </div>
                <div class="text-6xl opacity-30">
                    <i class="fas fa-watch"></i>
                </div>
            </div>
        </div>
        
        <!-- SelectPoints Banner -->
        <div class="card p-4 bg-gradient-to-r from-gold/10 to-yellow-100 border border-gold/30">
            <div class="flex items-center gap-4">
                <div class="w-12 h-12 bg-gold rounded-full flex items-center justify-center">
                    <i class="fas fa-coins text-navy"></i>
                </div>
                <div class="flex-1">
                    <p class="font-bold text-navy">SelectPoints</p>
                    <p class="text-sm text-gray-600">Planned: collect points with purchases and use them later.</p>
                </div>
            </div>
        </div>
        
        <!-- Devices -->
        <div>
            <div class="flex justify-between items-center mb-4">
                <h2 class="font-bold text-navy text-lg">
                    <i class="fas fa-user-md text-gold mr-2"></i>Health Devices
                </h2>
            </div>
            
            <div class="flex gap-4 overflow-x-auto pb-2 hide-scrollbar -mx-5 px-5">
                <!-- Product Card 1 -->
                <div class="card flex-shrink-0 w-44 product-card">
                    <div class="relative">
                        <div class="h-36 bg-gradient-to-br from-blue-100 to-blue-200 flex items-center justify-center">
                            <i class="fas fa-watch text-blue-600 text-5xl"></i>
                        </div>
                    </div>
                    <div class="p-3">
                        <h3 class="font-bold text-navy text-sm line-clamp-2">SelectTech Pro Watch</h3>
                        <div class="flex items-center justify-between mt-2">
                            <div>
                                <span class="font-bold text-navy">€299</span>
                            </div>
                        </div>
                    </div>
                </div>
                
                <!-- Product Card 2 -->
                <div class="card flex-shrink-0 w-44 product-card">
                    <div class="relative">
                        <div class="h-36 bg-gradient-to-br from-red-100 to-red-200 flex items-center justify-center">
                            <i class="fas fa-heartbeat text-red-600 text-5xl"></i>
                        </div>
                    </div>
                    <div class="p-3">
                        <h3 class="font-bold text-navy text-sm line-clamp-2">Blood Pressure Monitor</h3>
                        <div class="flex items-center justify-between mt-2">
                            <div>
                                <span class="font-bold text-navy">€89</span>
                            </div>
                        </div>
                    </div>
                </div>
                
                <!-- Product Card 3 -->
                <div class="card flex-shrink-0 w-44 product-card">
                    <div class="relative">
                        <div class="h-36 bg-gradient-to-br from-green-100 to-green-200 flex items-center justify-center">
                            <i class="fas fa-weight text-green-600 text-5xl"></i>
                        </div>
                    </div>
                    <div class="p-3">
                        <h3 class="font-bold text-navy text-sm line-clamp-2">Body Composition Scale</h3>
                        <div class="flex items-center justify-between mt-2">
                            <div>
                                <span class="font-bold text-navy">€79</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        
        <!-- Supplements Section -->
        <div>
            <div class="flex justify-between items-center mb-4">
                <h2 class="font-bold text-navy text-lg">
                    <i class="fas fa-pills text-gold mr-2"></i>Premium Supplements
                </h2>
            </div>
            
            <div class="grid grid-cols-2 gap-4">
                <!-- Supplement 1 -->
                <div class="card product-card">
                    <div class="relative">
                        <div class="h-32 bg-gradient-to-br from-yellow-100 to-orange-100 flex items-center justify-center">
                            <i class="fas fa-sun text-yellow-600 text-4xl"></i>
                        </div>
                    </div>
                    <div class="p-3">
                        <h3 class="font-bold text-navy text-sm">Vitamin D3+K2</h3>
                        <p class="text-xs text-gray-500">90 capsules</p>
                        <div class="flex items-center justify-between mt-2">
                            <span class="font-bold text-navy">€29</span>
                        </div>
                    </div>
                </div>
                
                <!-- Supplement 2 -->
                <div class="card product-card">
                    <div class="relative">
                        <div class="h-32 bg-gradient-to-br from-blue-100 to-cyan-100 flex items-center justify-center">
                            <i class="fas fa-fish text-blue-600 text-4xl"></i>
                        </div>
                    </div>
                    <div class="p-3">
                        <h3 class="font-bold text-navy text-sm">Omega-3 Fish Oil</h3>
                        <p class="text-xs text-gray-500">120 softgels</p>
                        <div class="flex items-center justify-between mt-2">
                            <span class="font-bold text-navy">€34</span>
                        </div>
                    </div>
                </div>
                
                <!-- Supplement 3 -->
                <div class="card product-card">
                    <div class="relative">
                        <div class="h-32 bg-gradient-to-br from-pink-100 to-rose-100 flex items-center justify-center">
                            <i class="fas fa-gem text-pink-600 text-4xl"></i>
                        </div>
                    </div>
                    <div class="p-3">
                        <h3 class="font-bold text-navy text-sm">Marine Collagen</h3>
                        <p class="text-xs text-gray-500">300g powder</p>
                        <div class="flex items-center justify-between mt-2">
                            <span class="font-bold text-navy">€45</span>
                        </div>
                    </div>
                </div>
                
                <!-- Supplement 4 -->
                <div class="card product-card">
                    <div class="relative">
                        <div class="h-32 bg-gradient-to-br from-green-100 to-emerald-100 flex items-center justify-center">
                            <i class="fas fa-leaf text-green-600 text-4xl"></i>
                        </div>
                    </div>
                    <div class="p-3">
                        <h3 class="font-bold text-navy text-sm">Magnesium Complex</h3>
                        <p class="text-xs text-gray-500">60 tablets</p>
                        <div class="flex items-center justify-between mt-2">
                            <span class="font-bold text-navy">€24</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        
        <!-- Subscription Boxes -->
        <div>
            <h2 class="font-bold text-navy text-lg mb-4">
                <i class="fas fa-box-open text-gold mr-2"></i>Monthly Wellness Boxes
            </h2>
            
            <div class="space-y-4">
                <div class="card p-4 border-2 border-gold">
                    <div class="flex items-center gap-4">
                        <div class="w-20 h-20 bg-gradient-to-br from-gold to-yellow-500 rounded-xl flex items-center justify-center">
                            <i class="fas fa-crown text-white text-2xl"></i>
                        </div>
                        <div class="flex-1">
                            <h3 class="font-bold text-navy">SelectWellness Premium</h3>
                            <p class="text-sm text-gray-500">Curated supplements + devices</p>
                            <div class="flex items-center gap-2 mt-2">
                                <span class="font-bold text-gold text-lg">€89/month</span>
                            </div>
                        </div>
                    </div>
                </div>
                
                <div class="card p-4">
                    <div class="flex items-center gap-4">
                        <div class="w-20 h-20 bg-gradient-to-br from-blue-400 to-blue-600 rounded-xl flex items-center justify-center">
                            <i class="fas fa-pills text-white text-2xl"></i>
                        </div>
                        <div class="flex-1">
                            <h3 class="font-bold text-navy">Vitamin Essentials</h3>
                            <p class="text-sm text-gray-500">Core daily supplements</p>
                            <div class="flex items-center gap-2 mt-2">
                                <span class="font-bold text-navy text-lg">€49/month</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </main>
    
    <!-- Unified Bottom Navigation v4.0 -->
    <style>${bottomNavStyles}</style>
    ${getUnifiedBottomNav('marketplace')}
</body>
</html>
`;
