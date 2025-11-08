const express = require('express');
const fs = require('fs');
const path = require('path');
const bodyParser = require('body-parser');
const cors = require('cors');

const DATA_FILE = path.join(__dirname, '..', 'data', 'store.json');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'swagmoneyfinesser';
const STRIPE_SECRET = process.env.STRIPE_SECRET_KEY || null;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

function loadStore(){
  try{ return JSON.parse(fs.readFileSync(DATA_FILE,'utf8')); }catch(e){ return {about:'swag.', products:[]}; }
}
function saveStore(data){ fs.mkdirSync(path.dirname(DATA_FILE), {recursive:true}); fs.writeFileSync(DATA_FILE, JSON.stringify(data,null,2)); }

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(PUBLIC_DIR));

// auth
function auth(req,res,next){
  const pw = req.headers['x-admin-pw'];
  if(pw !== ADMIN_PASSWORD) return res.status(401).json({error:'unauthorized'});
  next();
}

// api
app.get('/api/about',(req,res)=>{ res.json({about: loadStore().about}); });
app.post('/api/about', auth, (req,res)=>{ const st = loadStore(); st.about = req.body.about || ''; saveStore(st); res.json({success:true}); });

app.get('/api/products',(req,res)=>{ res.json(loadStore().products); });
app.post('/api/products', auth, (req,res)=>{ const st = loadStore(); const p = req.body; p.id = Date.now(); st.products.push(p); saveStore(st); res.json({success:true, product:p}); });
app.put('/api/products/:id', auth, (req,res)=>{ const id = parseInt(req.params.id); const st = loadStore(); const i = st.products.findIndex(x=>x.id===id); if(i<0) return res.status(404).json({error:'not found'}); st.products[i] = {...st.products[i], ...req.body}; saveStore(st); res.json({success:true, product:st.products[i]}); });
app.delete('/api/products/:id', auth, (req,res)=>{ const id = parseInt(req.params.id); const st = loadStore(); st.products = st.products.filter(x=>x.id!==id); saveStore(st); res.json({success:true}); });

// Stripe checkout session (optional)
app.post('/create-checkout-session', async (req,res)=>{
  const productId = req.body.productId;
  const store = loadStore();
  const product = store.products.find(p=>String(p.id)===String(productId));
  if(!product) return res.status(404).json({error:'product not found'});

  if(!STRIPE_SECRET){
    return res.json({url:null, message:'Stripe not configured. Set STRIPE_SECRET_KEY on server.'});
  }

  const stripe = require('stripe')(STRIPE_SECRET);

  try{
    const session = await stripe.checkout.sessions.create({
      payment_method_types:['card'],
      line_items:[{price_data:{
        currency:'usd',
        product_data:{name:product.name, description:product.description || product.short || ''},
        unit_amount: Math.round((product.price||0)*100)
      }, quantity:1}],
      mode:'payment',
      success_url: req.headers.referer || 'http://localhost:3000' + '?success=true',
      cancel_url: req.headers.referer || 'http://localhost:3000' + '?canceled=true'
    });
    res.json({url: session.url});
  }catch(err){
    console.error(err);
    res.status(500).json({error:'stripe error'});
  }
});


// banner endpoints
app.get('/api/banner', (req,res)=>{
  const st = loadStore();
  res.json(st.banner || {image:'swaglogo.jpg', text:''});
});
app.post('/api/banner', auth, (req,res)=>{
  const st = loadStore();
  st.banner = { image: req.body.image || st.banner && st.banner.image || 'swaglogo.jpg', text: req.body.text || st.banner && st.banner.text || '' };
  saveStore(st);
  res.json({success:true, banner:st.banner});
});

app.get('/product/:id', (req,res)=>{ res.sendFile(path.join(PUBLIC_DIR,'product.html')); });

const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=>console.log('swag server running on '+PORT));
