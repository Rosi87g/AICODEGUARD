import React, { useState, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { PublisherContext } from '../../context/PublisherContext';
import axios from 'axios';
import { toast } from 'react-toastify';

const PublisherForgotPassword = () => {
  const { backendUrl } = useContext(PublisherContext);
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      setLoading(true);

      const { data } = await axios.post(
        `${backendUrl}/api/admin/forgot-password`,
        { email }
      );

      if (data.success) {
        toast.success(data.message);
        setEmail('');
      } else {
        toast.error(data.message || 'Unable to send reset link');
      }

    } catch (err) {
      toast.error(
        err.response?.data?.message ||
        'Error sending reset link'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className='min-h-screen flex items-center justify-center pt-20 px-4'>

      <form
        onSubmit={handleSubmit}
        className='flex flex-col gap-3 p-8 w-full max-w-md border rounded-xl shadow-2xl bg-white'
      >

        <h2 className='text-xl font-semibold'>
          Forgot Password
        </h2>

        <p>
          Enter your publisher account email to receive a reset link.
        </p>

        <input
          type='email'
          placeholder='Email'
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className='border border-zinc-300 rounded w-full p-2 mt-1'
          required
        />

        <button
          type='submit'
          disabled={loading}
          className='bg-black text-white w-full py-2 rounded-md disabled:opacity-50'
        >
          {loading ? 'Sending...' : 'Send Reset Link'}
        </button>

        <button
          type='button'
          onClick={() => navigate('/publisher-login')}
          className='text-blue-600 underline'
        >
          Back to Login
        </button>

      </form>

    </div>
  );
};

export default PublisherForgotPassword;