import React, { useState, useContext } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PublisherContext } from '../../context/PublisherContext';
import axios from 'axios';
import { toast } from 'react-toastify';

const PublisherResetPassword = () => {
  const { token } = useParams();
  const { backendUrl } = useContext(PublisherContext);
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleReset = async (e) => {
    e.preventDefault();

    if (password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }

    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    try {
      setLoading(true);

      const { data } = await axios.post(
        `${backendUrl}/api/admin/reset-password/${token}`,
        {
          password
        }
      );

      if (data.success) {
        toast.success(
          'Password reset successfully. Please login.'
        );

        navigate('/publisher-login', {
          state: {
            redirectToLogin: true
          }
        });

      } else {
        toast.error(
          data.message || 'Password reset failed'
        );
      }

    } catch (err) {
      toast.error(
        err.response?.data?.message ||
        'Reset failed. The link may be expired.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className='min-h-screen flex items-center justify-center pt-20 px-4'>

      <form
        onSubmit={handleReset}
        className='flex flex-col gap-3 p-8 w-full max-w-md border rounded-xl shadow-2xl bg-white'
      >

        <h2 className='text-xl font-semibold'>
          Reset Password
        </h2>

        <p>
          Enter your new publisher account password.
        </p>

        <input
          type='password'
          placeholder='New Password'
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className='border border-zinc-300 rounded w-full p-2 mt-1'
          required
        />

        <input
          type='password'
          placeholder='Confirm New Password'
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          className='border border-zinc-300 rounded w-full p-2 mt-1'
          required
        />

        <button
          type='submit'
          disabled={loading}
          className='bg-black text-white w-full py-2 rounded-md disabled:opacity-50'
        >
          {loading ? 'Resetting...' : 'Reset Password'}
        </button>

      </form>

    </div>
  );
};

export default PublisherResetPassword;