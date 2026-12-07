
const {
  buildSchema,
  graphql
} = require('graphql');

const fs = require('fs').promises;
const path = require('path');

// Lokasi file JSON
const BOOKS_FILE = path.join(__dirname, '..', 'data', 'books.json');
const AUTHORS_FILE = path.join(__dirname, '..', 'data', 'authors.json');

// Membaca data buku
async function bacaBuku() {
  const data = await fs.readFile(BOOKS_FILE, 'utf8');
  return JSON.parse(data);
}

// Menyimpan data buku
async function simpanBuku(data) {
  await fs.writeFile(BOOKS_FILE, JSON.stringify(data, null, 2));
}

// Membaca data penulis
async function bacaPenulis() {
  const data = await fs.readFile(AUTHORS_FILE, 'utf8');
  return JSON.parse(data);
}

// Menyimpan data penulis
async function simpanPenulis(data) {
  await fs.writeFile(AUTHORS_FILE, JSON.stringify(data, null, 2));
}

// Validasi buku
function validasiBuku(data) {
  const kurang = ['title', 'category', 'price', 'currency', 'authorId']
    .filter(f => data[f] === undefined || data[f] === null || data[f] === '');

  if (kurang.length > 0) {
    return { error: `Field wajib belum diisi: ${kurang.join(', ')}` };
  }

  if (typeof data.title !== 'string' || !data.title.trim()) {
    return { error: 'Field title harus berupa teks yang tidak kosong' };
  }

  if (typeof data.category !== 'string' || !data.category.trim()) {
    return { error: 'Field category harus berupa teks yang tidak kosong' };
  }

  if (typeof data.price !== 'number' || !Number.isFinite(data.price) || data.price < 0) {
    return { error: 'Field price harus berupa angka yang valid dan >= 0' };
  }

  if (typeof data.currency !== 'string' || !/^[A-Za-z]{3}$/.test(data.currency)) {
    return { error: 'Field currency harus berupa kode mata uang 3 huruf' };
  }

  if (!Number.isInteger(data.authorId) || data.authorId < 1) {
    return { error: 'Field authorId harus berupa bilangan bulat positif' };
  }

  return {
    nilai: {
      title: data.title.trim(),
      category: data.category.trim(),
      price: data.price,
      currency: data.currency.toUpperCase(),
      authorId: data.authorId
    }
  };
}

// Skema GraphQL
const schema = buildSchema(`
  type Author {
    id: Int!
    name: String!
    country: String!
    books: [Book!]!
  }

  type Book {
    id: Int!
    title: String!
    category: String!
    price: Float!
    currency: String!
    authorId: Int!
    author: Author
  }

  type Query {
    books: [Book!]!
    book(id: Int!): Book
    authors: [Author!]!
    author(id: Int!): Author
  }

  type Mutation {
    addBook(
      title: String!
      category: String!
      price: Float!
      currency: String!
      authorId: Int!
    ): Book!

    addAuthor(
      name: String!
      country: String!
    ): Author!
  }
`);

// Menghubungkan setiap buku dengan data penulisnya
async function ambilBukuDenganPenulis() {
  const books = await bacaBuku();
  const authors = await bacaPenulis();

  return books.map(buku => ({
    ...buku,
    author: authors.find(a => a.id === buku.authorId) || null
  }));
}

// Menghubungkan setiap penulis dengan daftar bukunya
async function ambilPenulisDenganBuku() {
  const authors = await bacaPenulis();
  const books = await bacaBuku();

  return authors.map(author => ({
    ...author,
    books: books
      .filter(buku => buku.authorId === author.id)
      .map(buku => ({
        ...buku,
        author
      }))
  }));
}

// Resolver GraphQL
const root = {
books: async () => {
  return await ambilBukuDenganPenulis();
},

book: async ({ id }) => {
  const books = await ambilBukuDenganPenulis();
  return books.find(b => b.id === id) || null;
},

authors: async () => {
  return await ambilPenulisDenganBuku();
},

author: async ({ id }) => {
  const authors = await ambilPenulisDenganBuku();
  return authors.find(a => a.id === id) || null;
},

  addBook: async (args) => {
    const hasil = validasiBuku(args);

    if (hasil.error) {
      throw new Error(hasil.error);
    }

    const authors = await bacaPenulis();
    const tersedia = authors.some(a => a.id === hasil.nilai.authorId);

    if (!tersedia) {
      throw new Error('authorId tidak ditemukan');
    }

    const books = await bacaBuku();
    const newId = Math.max(0, ...books.map(b => b.id)) + 1;

    const bukuBaru = {
      id: newId,
      ...hasil.nilai
    };

    books.push(bukuBaru);
    await simpanBuku(books);

    return {
  ...bukuBaru,
  author: authors.find(a => a.id === bukuBaru.authorId) || null
};
  },

  addAuthor: async ({ name, country }) => {
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error('Field name harus berupa teks yang tidak kosong');
    }

    if (typeof country !== 'string' || !country.trim()) {
      throw new Error('Field country harus berupa teks yang tidak kosong');
    }

    const authors = await bacaPenulis();
    const newId = Math.max(0, ...authors.map(a => a.id)) + 1;

    const penulisBaru = {
      id: newId,
      name: name.trim(),
      country: country.trim()
    };

    authors.push(penulisBaru);
    await simpanPenulis(authors);

    return penulisBaru;
  }
};

// Mengekspor skema dan resolver
module.exports = {
  schema,
  root,
  graphql
};
